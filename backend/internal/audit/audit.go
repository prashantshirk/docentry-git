package audit

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"fmt"
	"net/http"
	"time"
)

type Entry struct {
	UserID    string
	Action    string // CREATE, UPDATE, DELETE, LOGIN, LOGOUT, CHANGE_PASSWORD
	Entity    string // user, patient, appointment
	EntityID  string
	Details   string
	IPAddress string
	UserAgent string
}

func genID() string {
	b := make([]byte, 8)
	_, _ = rand.Read(b)
	return fmt.Sprintf("aud_%d_%s", time.Now().Unix(), hex.EncodeToString(b))
}

func Record(ctx context.Context, tx *sql.Tx, entry Entry) error {
	id := genID()
	query := `
	INSERT INTO audit_log (id, user_id, action, entity, entity_id, details, ip_address, user_agent, created_at)
	VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
	`
	_, err := tx.ExecContext(ctx, query, id, entry.UserID, entry.Action, entry.Entity, entry.EntityID, entry.Details, entry.IPAddress, entry.UserAgent)
	return err
}

func FromRequest(r *http.Request, userID, action, entity, entityID, details string) Entry {
	ip := r.Header.Get("CF-Connecting-IP")
	if ip == "" {
		ip = r.Header.Get("X-Forwarded-For")
	}
	if ip == "" {
		ip = r.RemoteAddr
	}

	return Entry{
		UserID:    userID,
		Action:    action,
		Entity:    entity,
		EntityID:  entityID,
		Details:   details,
		IPAddress: ip,
		UserAgent: r.UserAgent(),
	}
}

