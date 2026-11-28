package handler

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/prashantshirk/docentry-git/backend/internal/audit"
	"github.com/prashantshirk/docentry-git/backend/internal/middleware"
	"github.com/prashantshirk/docentry-git/backend/internal/response"
)

type BillingHandler struct{}

func NewBillingHandler() *BillingHandler {
	return &BillingHandler{}
}

type InvoiceItemPayload struct {
	ItemType        string  `json:"item_type"` // service, medicine, custom
	ReferenceID     *string `json:"reference_id,omitempty"`
	Description     string  `json:"description"`
	Quantity        int     `json:"quantity"`
	UnitPriceCents  int     `json:"unit_price_cents"`
}

type CreateInvoiceRequest struct {
	PatientID     string               `json:"patient_id"`
	AppointmentID *string              `json:"appointment_id,omitempty"`
	DiscountCents int                  `json:"discount_cents"`
	TaxCents      int                  `json:"tax_cents"`
	Notes         *string              `json:"notes,omitempty"`
	Items         []InvoiceItemPayload `json:"items"`
}

type InvoiceDTO struct {
	ID             string               `json:"id"`
	PatientID      string               `json:"patient_id"`
	PatientName    string               `json:"patient_name"`
	PatientPhone   string               `json:"patient_phone,omitempty"`
	PatientAddress string               `json:"patient_address,omitempty"`
	AppointmentID  *string              `json:"appointment_id,omitempty"`
	InvoiceNumber  string               `json:"invoice_number"`
	Year           int                  `json:"year"`
	SubtotalCents  int                  `json:"subtotal_cents"`
	DiscountCents  int                  `json:"discount_cents"`
	TaxCents       int                  `json:"tax_cents"`
	TotalCents     int                  `json:"total_cents"`
	PaidCents      int                  `json:"paid_cents"`
	Status         string               `json:"status"`
	Notes          *string              `json:"notes,omitempty"`
	CreatedAt      string               `json:"created_at"`
	Items          []InvoiceItemPayload `json:"items,omitempty"`
}

func (h *BillingHandler) CreateInvoice(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.UserFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())

	var req CreateInvoiceRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_REQUEST", "Malformed JSON body")
		return
	}

	req.PatientID = strings.TrimSpace(req.PatientID)
	if req.PatientID == "" || len(req.Items) == 0 {
		response.Error(w, http.StatusBadRequest, "MISSING_FIELDS", "patient_id and at least one line item are required")
		return
	}

	// Resolve patient case-insensitively by Patient ID
	var canonicalPatientID, patientName string
	err := tdb.DB().QueryRowContext(r.Context(), `SELECT id, name FROM patients WHERE UPPER(id) = UPPER(?) AND deleted_at IS NULL`, req.PatientID).Scan(&canonicalPatientID, &patientName)
	if errors.Is(err, sql.ErrNoRows) {
		response.Error(w, http.StatusNotFound, "PATIENT_NOT_FOUND", "No registered patient found with ID "+req.PatientID)
		return
	}
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to look up patient")
		return
	}
	req.PatientID = canonicalPatientID

	// Calculate line items and subtotal
	subtotal := 0
	type itemComputed struct {
		InvoiceItemPayload
		totalCents int
	}
	computedItems := make([]itemComputed, 0, len(req.Items))

	for _, it := range req.Items {
		if it.Quantity <= 0 {
			it.Quantity = 1
		}
		if it.UnitPriceCents < 0 {
			it.UnitPriceCents = 0
		}
		itemTotal := it.Quantity * it.UnitPriceCents
		subtotal += itemTotal

		itemType := strings.ToLower(strings.TrimSpace(it.ItemType))
		if itemType != "service" && itemType != "medicine" && itemType != "custom" {
			itemType = "custom"
		}
		it.ItemType = itemType

		computedItems = append(computedItems, itemComputed{
			InvoiceItemPayload: it,
			totalCents:         itemTotal,
		})
	}

	total := subtotal - req.DiscountCents + req.TaxCents
	if total < 0 {
		total = 0
	}

	year := time.Now().Year()
	invoiceID := genRandomID("inv")
	var invoiceNum string

	err = tdb.WriteTx(r.Context(), func(tx *sql.Tx) error {
		// 1. Generate sequential invoice number for clinic in current year
		var nextSeq int
		seqQuery := `SELECT COALESCE(MAX(CAST(SUBSTR(invoice_number, 10) AS INTEGER)), 0) + 1 FROM invoices WHERE year = ?`
		if err := tx.QueryRowContext(r.Context(), seqQuery, year).Scan(&nextSeq); err != nil {
			return err
		}
		invoiceNum = fmt.Sprintf("INV-%d-%04d", year, nextSeq)

		// 2. Insert invoice header
		insertInv := `
			INSERT INTO invoices (id, patient_id, appointment_id, invoice_number, year, subtotal_cents, discount_cents, tax_cents, total_cents, paid_cents, status, notes)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'unpaid', ?)
		`
		_, err := tx.ExecContext(r.Context(), insertInv, invoiceID, req.PatientID, req.AppointmentID, invoiceNum, year, subtotal, req.DiscountCents, req.TaxCents, total, req.Notes)
		if err != nil {
			return err
		}

		// 3. Insert line items
		stmt, err := tx.PrepareContext(r.Context(), `
			INSERT INTO invoice_items (id, invoice_id, item_type, reference_id, description, quantity, unit_price_cents, total_cents)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?)
		`)
		if err != nil {
			return err
		}
		defer stmt.Close()

		for _, item := range computedItems {
			itemID := genRandomID("ini")
			if _, err := stmt.ExecContext(r.Context(), itemID, invoiceID, item.ItemType, item.ReferenceID, item.Description, item.Quantity, item.UnitPriceCents, item.totalCents); err != nil {
				return err
			}
		}

		return audit.Record(r.Context(), tx, audit.FromRequest(r, claims.UserID, "CREATE", "invoice", invoiceID, "Created invoice "+invoiceNum))
	})

	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to create invoice")
		return
	}

	response.JSON(w, http.StatusCreated, map[string]any{
		"id":             invoiceID,
		"patient_id":     req.PatientID,
		"patient_name":   patientName,
		"invoice_number": invoiceNum,
		"subtotal_cents": subtotal,
		"total_cents":    total,
		"status":         "unpaid",
	})
}

func (h *BillingHandler) ListInvoices(w http.ResponseWriter, r *http.Request) {
	tdb, _ := middleware.TenantDBFromContext(r.Context())

	patientID := strings.TrimSpace(r.URL.Query().Get("patient_id"))
	status := r.URL.Query().Get("status")

	limit := 50
	if l := r.URL.Query().Get("limit"); l != "" {
		if n, err := strconv.Atoi(l); err == nil && n > 0 {
			if n > 200 {
				n = 200
			}
			limit = n
		}
	}
	offset := 0
	if o := r.URL.Query().Get("offset"); o != "" {
		if n, err := strconv.Atoi(o); err == nil && n >= 0 {
			offset = n
		}
	}

	var conditions []string
	var args []any
	conditions = append(conditions, "i.deleted_at IS NULL")

	if patientID != "" {
		conditions = append(conditions, "UPPER(i.patient_id) = UPPER(?)")
		args = append(args, patientID)
	}
	if status != "" {
		conditions = append(conditions, "i.status = ?")
		args = append(args, status)
	}

	whereClause := strings.Join(conditions, " AND ")
	query := fmt.Sprintf(`
		SELECT i.id, i.patient_id, p.name as patient_name, COALESCE(p.phone, '') as patient_phone, COALESCE(p.address, '') as patient_address,
		       i.appointment_id, i.invoice_number, i.year, i.subtotal_cents, i.discount_cents, i.tax_cents,
		       i.total_cents, i.paid_cents, i.status, i.notes, i.created_at
		FROM invoices i
		JOIN patients p ON i.patient_id = p.id
		WHERE %s
		ORDER BY i.created_at DESC
		LIMIT ? OFFSET ?
	`, whereClause)

	args = append(args, limit, offset)
	rows, err := tdb.DB().QueryContext(r.Context(), query, args...)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to query invoices")
		return
	}

	list := make([]InvoiceDTO, 0)
	for rows.Next() {
		var inv InvoiceDTO
		if err := rows.Scan(
			&inv.ID, &inv.PatientID, &inv.PatientName, &inv.PatientPhone, &inv.PatientAddress, &inv.AppointmentID,
			&inv.InvoiceNumber, &inv.Year, &inv.SubtotalCents, &inv.DiscountCents, &inv.TaxCents,
			&inv.TotalCents, &inv.PaidCents, &inv.Status, &inv.Notes, &inv.CreatedAt,
		); err == nil {
			inv.Items = make([]InvoiceItemPayload, 0)
			list = append(list, inv)
		}
	}
	rows.Close()

	// Populate line items for each invoice (small bounded list)
	for idx := range list {
		itemRows, err := tdb.DB().QueryContext(r.Context(), `SELECT item_type, reference_id, description, quantity, unit_price_cents FROM invoice_items WHERE invoice_id = ?`, list[idx].ID)
		if err == nil {
			for itemRows.Next() {
				var it InvoiceItemPayload
				if err := itemRows.Scan(&it.ItemType, &it.ReferenceID, &it.Description, &it.Quantity, &it.UnitPriceCents); err == nil {
					list[idx].Items = append(list[idx].Items, it)
				}
			}
			itemRows.Close()
		}
	}

	response.JSON(w, http.StatusOK, list)
}

func (h *BillingHandler) GetInvoice(w http.ResponseWriter, r *http.Request) {
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	invoiceID := chi.URLParam(r, "id")

	query := `
		SELECT i.id, i.patient_id, p.name as patient_name, COALESCE(p.phone, '') as patient_phone, COALESCE(p.address, '') as patient_address,
		       i.appointment_id, i.invoice_number, i.year, i.subtotal_cents, i.discount_cents, i.tax_cents,
		       i.total_cents, i.paid_cents, i.status, i.notes, i.created_at
		FROM invoices i
		JOIN patients p ON i.patient_id = p.id
		WHERE i.id = ? AND i.deleted_at IS NULL
	`
	var inv InvoiceDTO
	err := tdb.DB().QueryRowContext(r.Context(), query, invoiceID).Scan(
		&inv.ID, &inv.PatientID, &inv.PatientName, &inv.PatientPhone, &inv.PatientAddress, &inv.AppointmentID,
		&inv.InvoiceNumber, &inv.Year, &inv.SubtotalCents, &inv.DiscountCents, &inv.TaxCents,
		&inv.TotalCents, &inv.PaidCents, &inv.Status, &inv.Notes, &inv.CreatedAt,
	)
	if errors.Is(err, sql.ErrNoRows) {
		response.Error(w, http.StatusNotFound, "NOT_FOUND", "Invoice not found")
		return
	}
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to query invoice")
		return
	}

	// Fetch line items
	itemRows, err := tdb.DB().QueryContext(r.Context(), `SELECT item_type, reference_id, description, quantity, unit_price_cents FROM invoice_items WHERE invoice_id = ?`, invoiceID)
	if err == nil {
		defer itemRows.Close()
		inv.Items = make([]InvoiceItemPayload, 0)
		for itemRows.Next() {
			var it InvoiceItemPayload
			if err := itemRows.Scan(&it.ItemType, &it.ReferenceID, &it.Description, &it.Quantity, &it.UnitPriceCents); err == nil {
				inv.Items = append(inv.Items, it)
			}
		}
	}

	response.JSON(w, http.StatusOK, inv)
}

type RecordPaymentRequest struct {
	AmountCents    int     `json:"amount_cents"`
	PaymentMethod  string  `json:"payment_method"` // cash, upi, card, bank_transfer, other
	TransactionRef *string `json:"transaction_ref,omitempty"`
	Notes          *string `json:"notes,omitempty"`
}

func (h *BillingHandler) RecordPayment(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.UserFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	invoiceID := chi.URLParam(r, "id")

	var req RecordPaymentRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_REQUEST", "Malformed JSON body")
		return
	}

	if req.AmountCents <= 0 {
		response.Error(w, http.StatusBadRequest, "INVALID_AMOUNT", "Payment amount must be greater than 0")
		return
	}

	req.PaymentMethod = strings.ToLower(strings.TrimSpace(req.PaymentMethod))
	validMethods := map[string]bool{"cash": true, "upi": true, "card": true, "bank_transfer": true, "other": true}
	if !validMethods[req.PaymentMethod] {
		response.Error(w, http.StatusBadRequest, "INVALID_METHOD", "Invalid payment method")
		return
	}

	year := time.Now().Year()
	paymentID := genRandomID("pay")
	var receiptNum string
	var newStatus string
	var updatedPaid int

	err := tdb.WriteTx(r.Context(), func(tx *sql.Tx) error {
		var patientID string
		var totalCents, currentPaid int
		var status string
		err := tx.QueryRowContext(r.Context(), `SELECT patient_id, total_cents, paid_cents, status FROM invoices WHERE id = ? AND deleted_at IS NULL`, invoiceID).Scan(&patientID, &totalCents, &currentPaid, &status)
		if errors.Is(err, sql.ErrNoRows) {
			return errors.New("NOT_FOUND")
		}
		if err != nil {
			return err
		}

		if status == "paid" {
			return errors.New("ALREADY_PAID")
		}
		if status == "void" {
			return errors.New("INVOICE_VOID")
		}

		// 1. Generate sequential receipt number per clinic per year
		var nextSeq int
		seqQuery := `SELECT COALESCE(MAX(CAST(SUBSTR(receipt_number, 10) AS INTEGER)), 0) + 1 FROM payments WHERE year = ?`
		if err := tx.QueryRowContext(r.Context(), seqQuery, year).Scan(&nextSeq); err != nil {
			return err
		}
		receiptNum = fmt.Sprintf("REC-%d-%04d", year, nextSeq)

		// 2. Insert payment record
		insertPay := `
			INSERT INTO payments (id, invoice_id, patient_id, receipt_number, year, amount_cents, payment_method, transaction_ref, notes, recorded_by)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		`
		_, err = tx.ExecContext(r.Context(), insertPay, paymentID, invoiceID, patientID, receiptNum, year, req.AmountCents, req.PaymentMethod, req.TransactionRef, req.Notes, claims.UserID)
		if err != nil {
			return err
		}

		// 3. Update invoice paid_cents and status
		updatedPaid = currentPaid + req.AmountCents
		if updatedPaid >= totalCents {
			newStatus = "paid"
		} else {
			newStatus = "partially_paid"
		}

		_, err = tx.ExecContext(r.Context(), `UPDATE invoices SET paid_cents = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, updatedPaid, newStatus, invoiceID)
		if err != nil {
			return err
		}

		return audit.Record(r.Context(), tx, audit.FromRequest(r, claims.UserID, "CREATE", "payment", paymentID, fmt.Sprintf("Recorded payment %d cents with receipt %s", req.AmountCents, receiptNum)))
	})

	if err != nil {
		switch err.Error() {
		case "NOT_FOUND":
			response.Error(w, http.StatusNotFound, "NOT_FOUND", "Invoice not found")
		case "ALREADY_PAID":
			response.Error(w, http.StatusBadRequest, "ALREADY_PAID", "Invoice is already fully paid")
		case "INVOICE_VOID":
			response.Error(w, http.StatusBadRequest, "INVOICE_VOID", "Cannot pay a voided invoice")
		default:
			response.Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
		}
		return
	}

	response.JSON(w, http.StatusCreated, map[string]any{
		"payment_id":     paymentID,
		"receipt_number": receiptNum,
		"amount_cents":   req.AmountCents,
		"invoice_status": newStatus,
		"paid_cents":     updatedPaid,
	})
}

func (h *BillingHandler) GetPatientBalance(w http.ResponseWriter, r *http.Request) {
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	patientID := chi.URLParam(r, "id")

	query := `
		SELECT COALESCE(SUM(total_cents), 0), COALESCE(SUM(paid_cents), 0), COALESCE(SUM(total_cents - paid_cents), 0)
		FROM invoices
		WHERE patient_id = ? AND status != 'void' AND deleted_at IS NULL
	`
	var totalBilled, totalPaid, outstanding int
	err := tdb.DB().QueryRowContext(r.Context(), query, patientID).Scan(&totalBilled, &totalPaid, &outstanding)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to calculate balance")
		return
	}

	// Fetch open invoices
	openQuery := `
		SELECT id, invoice_number, total_cents, paid_cents, (total_cents - paid_cents) as due_cents, status, created_at
		FROM invoices
		WHERE patient_id = ? AND status IN ('unpaid', 'partially_paid') AND deleted_at IS NULL
		ORDER BY created_at ASC
	`
	rows, err := tdb.DB().QueryContext(r.Context(), openQuery, patientID)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to query open invoices")
		return
	}
	defer rows.Close()

	type openInv struct {
		ID            string `json:"id"`
		InvoiceNumber string `json:"invoice_number"`
		TotalCents    int    `json:"total_cents"`
		PaidCents     int    `json:"paid_cents"`
		DueCents      int    `json:"due_cents"`
		Status        string `json:"status"`
		CreatedAt     string `json:"created_at"`
	}
	openInvoices := make([]openInv, 0)
	for rows.Next() {
		var o openInv
		if err := rows.Scan(&o.ID, &o.InvoiceNumber, &o.TotalCents, &o.PaidCents, &o.DueCents, &o.Status, &o.CreatedAt); err == nil {
			openInvoices = append(openInvoices, o)
		}
	}

	response.JSON(w, http.StatusOK, map[string]any{
		"patient_id":                patientID,
		"total_billed_cents":        totalBilled,
		"total_paid_cents":          totalPaid,
		"outstanding_balance_cents": outstanding,
		"open_invoices":             openInvoices,
	})
}

