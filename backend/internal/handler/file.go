package handler

import (
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/prashantshirk/docentry-git/backend/internal/audit"
	"github.com/prashantshirk/docentry-git/backend/internal/middleware"
	"github.com/prashantshirk/docentry-git/backend/internal/response"
)

type FileHandler struct {
	baseDataDir string
}

func NewFileHandler(baseDataDir string) *FileHandler {
	return &FileHandler{baseDataDir: baseDataDir}
}

var allowedMimeTypes = map[string]string{
	"image/jpeg":      ".jpg",
	"image/png":       ".png",
	"image/webp":      ".webp",
	"application/pdf": ".pdf",
}

type FileItem struct {
	ID             string  `json:"id"`
	PatientID      string  `json:"patient_id"`
	ConsultationID *string `json:"consultation_id,omitempty"`
	FileName       string  `json:"file_name"`
	FileSizeBytes  int64   `json:"file_size_bytes"`
	MimeType       string  `json:"mime_type"`
	UploadedBy     string  `json:"uploaded_by"`
	Notes          *string `json:"notes,omitempty"`
	CreatedAt      string  `json:"created_at"`
}

func (h *FileHandler) Upload(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.UserFromContext(r.Context())
	tenant, _ := middleware.TenantFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	patientID := chi.URLParam(r, "id")

	// 5 MB hard limit on the request body to prevent memory spikes
	r.Body = http.MaxBytesReader(w, r.Body, 5*1024*1024+1024)

	// Parse multipart reader (32 KB buffer; streams remainder)
	reader, err := r.MultipartReader()
	if err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_MULTIPART", "Expected multipart/form-data")
		return
	}

	var notes string
	var consultationID *string
	var fileCreated bool
	var fileID, fileName, storedName, mimeType string
	var fileSizeBytes int64

	// Tenant files directory on disk
	tenantFilesDir := filepath.Join(h.baseDataDir, "tenants", tenant.Slug, "files")
	if err := os.MkdirAll(tenantFilesDir, 0700); err != nil {
		response.Error(w, http.StatusInternalServerError, "FS_ERROR", "Failed to create files directory")
		return
	}

	for {
		part, err := reader.NextPart()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			response.Error(w, http.StatusBadRequest, "STREAM_ERROR", err.Error())
			return
		}

		formName := part.FormName()
		if formName == "notes" {
			data, _ := io.ReadAll(part)
			notes = string(data)
			continue
		}
		if formName == "consultation_id" {
			data, _ := io.ReadAll(part)
			s := string(data)
			if s != "" {
				consultationID = &s
			}
			continue
		}

		if formName == "file" {
			fileName = filepath.Base(part.FileName())
			contentType := part.Header.Get("Content-Type")

			// Check mime type against allowlist
			ext, ok := allowedMimeTypes[strings.ToLower(contentType)]
			if !ok {
				response.Error(w, http.StatusBadRequest, "INVALID_FILE_TYPE", "Only JPEG, PNG, WEBP, and PDF files are allowed")
				return
			}
			mimeType = contentType

			fileID = genRandomID("fil")
			hasher := sha256.New()

			// Create temp file on disk first
			tempPath := filepath.Join(tenantFilesDir, fileID+".tmp")
			outFile, err := os.OpenFile(tempPath, os.O_CREATE|os.O_WRONLY, 0600)
			if err != nil {
				response.Error(w, http.StatusInternalServerError, "FS_ERROR", "Failed to create target file")
				return
			}

			// Stream directly from network to disk while computing hash
			tee := io.TeeReader(part, hasher)
			written, err := io.Copy(outFile, tee)
			_ = outFile.Close()

			if err != nil {
				_ = os.Remove(tempPath)
				response.Error(w, http.StatusBadRequest, "UPLOAD_FAILED", "Failed during file streaming")
				return
			}

			fileSizeBytes = written
			hashStr := hex.EncodeToString(hasher.Sum(nil))
			storedName = hashStr + ext
			finalPath := filepath.Join(tenantFilesDir, storedName)

			// Rename tmp to content-addressed hash name
			_ = os.Rename(tempPath, finalPath)
			fileCreated = true
		}
	}

	if !fileCreated {
		response.Error(w, http.StatusBadRequest, "NO_FILE", "No file found in request")
		return
	}

	err = tdb.WriteTx(r.Context(), func(tx *sql.Tx) error {
		query := `
			INSERT INTO patient_files (id, patient_id, consultation_id, file_name, stored_name, file_size_bytes, mime_type, uploaded_by, notes)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
		`
		_, err := tx.ExecContext(r.Context(), query, fileID, patientID, consultationID, fileName, storedName, fileSizeBytes, mimeType, claims.UserID, notes)
		if err != nil {
			return err
		}

		return audit.Record(r.Context(), tx, audit.FromRequest(r, claims.UserID, "CREATE", "patient_file", fileID, "Uploaded patient file "+fileName))
	})

	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to register file")
		return
	}

	response.JSON(w, http.StatusCreated, map[string]any{
		"id":              fileID,
		"file_name":       fileName,
		"file_size_bytes": fileSizeBytes,
		"mime_type":       mimeType,
	})
}

func (h *FileHandler) ListByPatient(w http.ResponseWriter, r *http.Request) {
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	patientID := chi.URLParam(r, "id")

	query := `
		SELECT id, patient_id, consultation_id, file_name, file_size_bytes, mime_type, uploaded_by, notes, created_at
		FROM patient_files
		WHERE patient_id = ? AND deleted_at IS NULL
		ORDER BY created_at DESC
	`
	rows, err := tdb.DB().QueryContext(r.Context(), query, patientID)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to query files")
		return
	}
	defer rows.Close()

	files := make([]FileItem, 0)
	for rows.Next() {
		var f FileItem
		if err := rows.Scan(&f.ID, &f.PatientID, &f.ConsultationID, &f.FileName, &f.FileSizeBytes, &f.MimeType, &f.UploadedBy, &f.Notes, &f.CreatedAt); err == nil {
			files = append(files, f)
		}
	}

	response.JSON(w, http.StatusOK, files)
}

func (h *FileHandler) Download(w http.ResponseWriter, r *http.Request) {
	tenant, _ := middleware.TenantFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	fileID := chi.URLParam(r, "id")

	var fileName, storedName, mimeType string
	query := `SELECT file_name, stored_name, mime_type FROM patient_files WHERE id = ? AND deleted_at IS NULL`
	err := tdb.DB().QueryRowContext(r.Context(), query, fileID).Scan(&fileName, &storedName, &mimeType)
	if errors.Is(err, sql.ErrNoRows) {
		response.Error(w, http.StatusNotFound, "NOT_FOUND", "File not found")
		return
	}
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to query file metadata")
		return
	}

	filePath := filepath.Join(h.baseDataDir, "tenants", tenant.Slug, "files", storedName)
	f, err := os.Open(filePath)
	if err != nil {
		response.Error(w, http.StatusNotFound, "FILE_NOT_FOUND_ON_DISK", "Underlying file is missing")
		return
	}
	defer f.Close()

	w.Header().Set("Content-Type", mimeType)
	w.Header().Set("Content-Disposition", fmt.Sprintf(`inline; filename="%s"`, fileName))

	// Stream from disk directly into HTTP response writer
	_, _ = io.Copy(w, f)
}

func (h *FileHandler) Delete(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.UserFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	fileID := chi.URLParam(r, "id")

	err := tdb.WriteTx(r.Context(), func(tx *sql.Tx) error {
		res, err := tx.ExecContext(r.Context(), `UPDATE patient_files SET deleted_at = CURRENT_TIMESTAMP WHERE id = ? AND deleted_at IS NULL`, fileID)
		if err != nil {
			return err
		}
		n, _ := res.RowsAffected()
		if n == 0 {
			return errors.New("NOT_FOUND")
		}

		return audit.Record(r.Context(), tx, audit.FromRequest(r, claims.UserID, "DELETE", "patient_file", fileID, "Soft-deleted file"))
	})

	if err != nil {
		if err.Error() == "NOT_FOUND" {
			response.Error(w, http.StatusNotFound, "NOT_FOUND", "File not found")
			return
		}
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
		return
	}

	response.JSON(w, http.StatusOK, map[string]any{"success": true})
}

