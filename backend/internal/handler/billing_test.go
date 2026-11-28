package handler_test

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/prashantshirk/docentry-git/backend/internal/auth"
	"github.com/prashantshirk/docentry-git/backend/internal/control"
	"github.com/prashantshirk/docentry-git/backend/internal/handler"
	"github.com/prashantshirk/docentry-git/backend/internal/middleware"
	"github.com/prashantshirk/docentry-git/backend/internal/reminders"
	"github.com/prashantshirk/docentry-git/backend/internal/tenant"
)

func TestBillingPaymentsAndReceipts(t *testing.T) {
	tempDir, err := os.MkdirTemp("", "clinic-billing-test-*")
	if err != nil {
		t.Fatalf("temp dir error: %v", err)
	}
	defer os.RemoveAll(tempDir)

	jwtSecret := "test-billing-jwt-secret-key-12345"
	ctx := context.Background()

	ctrlDB, err := control.Open(filepath.Join(tempDir, "control.db"))
	if err != nil {
		t.Fatalf("open control db: %v", err)
	}
	defer ctrlDB.Close()

	cache := tenant.NewCache(5, func(slug string) string {
		return filepath.Join(tempDir, slug+".db")
	})
	defer cache.CloseAll()

	clinic, err := ctrlDB.CreateTenant(ctx, "c_billing", "billing-clinic", "Billing Clinic", "key_bill_123", "*", "pro")
	if err != nil {
		t.Fatalf("create tenant: %v", err)
	}

	tdb, err := cache.Get(ctx, clinic.Slug)
	if err != nil {
		t.Fatalf("get tenant db: %v", err)
	}

	// Seed user and patient
	patientID := "pat_bill_1"
	userID := "usr_admin"
	err = tdb.Write(ctx, func(db *sql.DB) error {
		_, err := db.Exec(`INSERT INTO users (id, name, email, password_hash, role) VALUES (?, 'Admin User', 'admin@clinic.com', 'hash', 'owner')`, userID)
		if err != nil {
			return err
		}
		_, err = db.Exec(`INSERT INTO patients (id, name, phone) VALUES (?, 'Billing Patient', '9876543210')`, patientID)
		return err
	})
	if err != nil {
		t.Fatalf("seed patient error: %v", err)
	}

	billingHandler := handler.NewBillingHandler()
	r := chi.NewRouter()
	r.Group(func(cr chi.Router) {
		cr.Use(middleware.RequireTenant(ctrlDB, cache))
		cr.Use(middleware.RequireAuth(jwtSecret))
		cr.Post("/api/clinic/invoices", billingHandler.CreateInvoice)
		cr.Get("/api/clinic/invoices/{id}", billingHandler.GetInvoice)
		cr.Post("/api/clinic/invoices/{id}/payments", billingHandler.RecordPayment)
		cr.Get("/api/clinic/patients/{id}/balance", billingHandler.GetPatientBalance)
	})

	token, _ := auth.GenerateAccessToken(jwtSecret, "usr_admin", clinic.ID, "owner", "owner@clinic.com")

	// 1. Create Invoice with 2 line items, $5 discount, $10 tax
	invPayload := map[string]any{
		"patient_id":     patientID,
		"discount_cents": 500,  // -$5.00
		"tax_cents":      1000, // +$10.00
		"items": []map[string]any{
			{"item_type": "service", "description": "Consultation", "quantity": 1, "unit_price_cents": 5000}, // $50
			{"item_type": "medicine", "description": "Antibiotics", "quantity": 2, "unit_price_cents": 1500}, // $30
		},
	}
	body, _ := json.Marshal(invPayload)
	req := httptest.NewRequest("POST", "/api/clinic/invoices", bytes.NewReader(body))
	req.Header.Set("X-Clinic-Id", clinic.ID)
	req.Header.Set("X-Clinic-Key", "key_bill_123")
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)

	if rec.Code != http.StatusCreated {
		t.Fatalf("create invoice failed with %d: %s", rec.Code, rec.Body.String())
	}

	var createdInv map[string]any
	_ = json.Unmarshal(rec.Body.Bytes(), &createdInv)
	invID := createdInv["id"].(string)
	invNum := createdInv["invoice_number"].(string)

	year := time.Now().Year()
	expectedNum := fmt.Sprintf("INV-%d-0001", year)
	if invNum != expectedNum {
		t.Errorf("expected invoice number %s, got %s", expectedNum, invNum)
	}

	// Subtotal = $50 + $30 = $80 (8000 cents); Total = 8000 - 500 + 1000 = 8500 cents ($85.00)
	totalCents := int(createdInv["total_cents"].(float64))
	if totalCents != 8500 {
		t.Errorf("expected total 8500 cents, got %d", totalCents)
	}

	// 2. Check Patient Balance before payment
	reqBal := httptest.NewRequest("GET", "/api/clinic/patients/"+patientID+"/balance", nil)
	reqBal.Header.Set("X-Clinic-Id", clinic.ID)
	reqBal.Header.Set("X-Clinic-Key", "key_bill_123")
	reqBal.Header.Set("Authorization", "Bearer "+token)
	recBal := httptest.NewRecorder()
	r.ServeHTTP(recBal, reqBal)

	var balRes map[string]any
	_ = json.Unmarshal(recBal.Body.Bytes(), &balRes)
	if int(balRes["outstanding_balance_cents"].(float64)) != 8500 {
		t.Errorf("expected outstanding balance 8500, got %v", balRes["outstanding_balance_cents"])
	}

	// 3. Record Partial Payment: $50.00 (5000 cents) via UPI
	payPayload := map[string]any{
		"amount_cents":    5000,
		"payment_method":  "upi",
		"transaction_ref": "UPI-TXN-998811",
	}
	bodyPay, _ := json.Marshal(payPayload)
	reqPay := httptest.NewRequest("POST", "/api/clinic/invoices/"+invID+"/payments", bytes.NewReader(bodyPay))
	reqPay.Header.Set("X-Clinic-Id", clinic.ID)
	reqPay.Header.Set("X-Clinic-Key", "key_bill_123")
	reqPay.Header.Set("Authorization", "Bearer "+token)
	reqPay.Header.Set("Content-Type", "application/json")
	recPay := httptest.NewRecorder()
	r.ServeHTTP(recPay, reqPay)

	if recPay.Code != http.StatusCreated {
		t.Fatalf("partial payment failed: %s", recPay.Body.String())
	}

	var payRes map[string]any
	_ = json.Unmarshal(recPay.Body.Bytes(), &payRes)
	receiptNum := payRes["receipt_number"].(string)
	expectedReceipt := fmt.Sprintf("REC-%d-0001", year)
	if receiptNum != expectedReceipt {
		t.Errorf("expected receipt number %s, got %s", expectedReceipt, receiptNum)
	}
	if payRes["invoice_status"].(string) != "partially_paid" {
		t.Errorf("expected status 'partially_paid', got %s", payRes["invoice_status"])
	}

	// 4. Record Final Settlement Payment: $35.00 (3500 cents) via Cash
	payFinal := map[string]any{
		"amount_cents":   3500,
		"payment_method": "cash",
	}
	bodyFinal, _ := json.Marshal(payFinal)
	reqFinal := httptest.NewRequest("POST", "/api/clinic/invoices/"+invID+"/payments", bytes.NewReader(bodyFinal))
	reqFinal.Header.Set("X-Clinic-Id", clinic.ID)
	reqFinal.Header.Set("X-Clinic-Key", "key_bill_123")
	reqFinal.Header.Set("Authorization", "Bearer "+token)
	reqFinal.Header.Set("Content-Type", "application/json")
	recFinal := httptest.NewRecorder()
	r.ServeHTTP(recFinal, reqFinal)

	var finalPayRes map[string]any
	_ = json.Unmarshal(recFinal.Body.Bytes(), &finalPayRes)
	if finalPayRes["invoice_status"].(string) != "paid" {
		t.Errorf("expected status 'paid', got %s", finalPayRes["invoice_status"])
	}

	// 5. Verify Balance is now $0
	recBal2 := httptest.NewRecorder()
	r.ServeHTTP(recBal2, reqBal)
	var balRes2 map[string]any
	_ = json.Unmarshal(recBal2.Body.Bytes(), &balRes2)
	if int(balRes2["outstanding_balance_cents"].(float64)) != 0 {
		t.Errorf("expected outstanding balance 0, got %v", balRes2["outstanding_balance_cents"])
	}
}

func TestReminderClickToSendLink(t *testing.T) {
	provider := reminders.NewClickToSendProvider()

	phone := "+1 (555) 123-4567"
	message := "Your appointment is confirmed for 10:00 AM."

	waLink := provider.GenerateLink("whatsapp", phone, message)
	expectedPrefix := "https://wa.me/15551234567?text="
	if len(waLink) < len(expectedPrefix) || waLink[:len(expectedPrefix)] != expectedPrefix {
		t.Errorf("expected wa.me sanitized link, got: %s", waLink)
	}

	smsLink := provider.GenerateLink("sms", phone, message)
	expectedSMSPrefix := "sms:15551234567?body="
	if len(smsLink) < len(expectedSMSPrefix) || smsLink[:len(expectedSMSPrefix)] != expectedSMSPrefix {
		t.Errorf("expected sms sanitized link, got: %s", smsLink)
	}
}
