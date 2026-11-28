package main

import (
	"context"
	"database/sql"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"runtime"
	"runtime/debug"
	"syscall"
	"time"

	"github.com/go-chi/chi/v5"
	chiMiddleware "github.com/go-chi/chi/v5/middleware"
	"github.com/prashantshirk/docentry-git/backend/internal/auth"
	"github.com/prashantshirk/docentry-git/backend/internal/config"
	"github.com/prashantshirk/docentry-git/backend/internal/control"
	"github.com/prashantshirk/docentry-git/backend/internal/handler"
	"github.com/prashantshirk/docentry-git/backend/internal/middleware"
	"github.com/prashantshirk/docentry-git/backend/internal/reminders"
	"github.com/prashantshirk/docentry-git/backend/internal/response"
	"github.com/prashantshirk/docentry-git/backend/internal/tenant"
	"golang.org/x/sync/errgroup"
	"golang.org/x/time/rate"
)

var startTime = time.Now()

func main() {
	cfg := config.Load()

	// Check for CLI subcommands (e.g. `clinicd admin create` or `clinic-server admin create`)
	if len(os.Args) > 1 && os.Args[1] == "admin" {
		handleAdminCLI(cfg)
		return
	}

	isProd := cfg.Env == "production"

	// 1. Structured Logging
	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{
		Level: slog.LevelInfo,
	}))
	slog.SetDefault(logger)

	memLimit := debug.SetMemoryLimit(-1)
	slog.Info("initializing clinic CRM backend",
		"port", cfg.Port,
		"env", cfg.Env,
		"data_dir", cfg.DataDir,
		"max_open_tenants", cfg.MaxOpenTenants,
		"gomemlimit_bytes", memLimit,
	)

	// 2. Open Control DB
	controlDB, err := control.Open(cfg.ControlDBPath())
	if err != nil {
		slog.Error("failed to open control db", "err", err)
		os.Exit(1)
	}
	defer controlDB.Close()

	// 3. Initialize Tenant LRU Cache
	tenantCache := tenant.NewCache(cfg.MaxOpenTenants, func(slug string) string {
		return cfg.TenantDBPath(slug)
	})
	defer tenantCache.CloseAll()

	// 4. Seed Demo Tenant if empty (for local testing with curl)
	seedDemoTenant(controlDB, tenantCache)

	// 5. Initialize Rate Limiters & Lockout Manager
	ipLimiter := middleware.NewIPRateLimiter(rate.Limit(cfg.RateLimitRPS), cfg.RateLimitBurst)
	lockoutManager := auth.NewLockoutManager(5, 15*time.Minute)

	// 6. Initialize Handlers
	authHandler := handler.NewAuthHandler(cfg.JWTSecret, isProd, lockoutManager)
	userHandler := handler.NewUserHandler()
	patientHandler := handler.NewPatientHandler()
	doctorHandler := handler.NewDoctorHandler()
	serviceHandler := handler.NewServiceHandler()
	appointmentHandler := handler.NewAppointmentHandler()
	queueHandler := handler.NewQueueHandler()
	consultationHandler := handler.NewConsultationHandler()
	prescriptionHandler := handler.NewPrescriptionHandler()
	fileHandler := handler.NewFileHandler(cfg.DataDir)
	billingHandler := handler.NewBillingHandler()
	reminderWorker := reminders.NewWorker(nil)
	reminderHandler := handler.NewReminderHandler(reminderWorker)
	analyticsHandler := handler.NewAnalyticsHandler()
	exportHandler := handler.NewExportHandler()
	settingsHandler := handler.NewSettingsHandler()
	chatHandler := handler.NewChatHandler()
	publicBookingHandler := handler.NewPublicBookingHandler(controlDB, tenantCache)
	adminHandler := handler.NewAdminHandler(controlDB, tenantCache, cfg.JWTSecret, cfg.DataDir)
	patientPortalHandler := handler.NewPatientPortalHandler(cfg.JWTSecret)

	// 7. Router Setup
	r := chi.NewRouter()

	r.Use(chiMiddleware.RequestID)
	r.Use(chiMiddleware.RealIP)
	r.Use(middleware.StructuredLogger(logger))
	r.Use(chiMiddleware.Recoverer)
	r.Use(chiMiddleware.Compress(5))
	r.Use(middleware.DynamicCORS())
	r.Use(middleware.RateLimit(ipLimiter))

	// Health check endpoint
	healthCheckHandler := func(w http.ResponseWriter, r *http.Request) {
		var m runtime.MemStats
		runtime.ReadMemStats(&m)

		response.JSON(w, http.StatusOK, map[string]any{
			"status":          "ok",
			"uptime_sec":      int(time.Since(startTime).Seconds()),
			"open_tenant_dbs": tenantCache.Len(),
			"alloc_bytes":     m.Alloc,
			"sys_bytes":       m.Sys,
			"num_goroutines":  runtime.NumGoroutine(),
		})
	}
	r.Get("/healthz", healthCheckHandler)
	r.Get("/health", healthCheckHandler)

	// Public Online Booking Endpoints (Rate Limited, Captcha-Ready)
	r.Get("/api/public/clinic/{slug}/branding", publicBookingHandler.GetBranding)
	r.Get("/api/public/clinic/{slug}/doctors", publicBookingHandler.ListDoctors)
	r.Get("/api/public/clinic/{slug}/slots", publicBookingHandler.GetSlots)
	r.Get("/api/public/clinic/{slug}/patient/{patient_id}", publicBookingHandler.LookupPatient)
	r.Post("/api/public/clinic/{slug}/book", publicBookingHandler.Book)

	// Super-Admin Routes (Audience: clinic-crm-admin)
	r.Post("/admin/auth/login", adminHandler.Login)
	r.Group(func(ar chi.Router) {
		ar.Use(middleware.RequireAdminAuth(cfg.JWTSecret))

		ar.Get("/admin/clinics", adminHandler.ListClinics)
		ar.Post("/admin/clinics", adminHandler.CreateClinic)
		ar.Get("/admin/clinics/{id}", adminHandler.GetClinic)
		ar.Patch("/admin/clinics/{id}", adminHandler.UpdateClinic)
		ar.Post("/admin/clinics/{id}/rotate-key", adminHandler.RotateKey)
		ar.Post("/admin/clinics/{id}/suspend", func(w http.ResponseWriter, r *http.Request) {
			adminHandler.SetStatus(w, r, "suspended")
		})
		ar.Post("/admin/clinics/{id}/resume", func(w http.ResponseWriter, r *http.Request) {
			adminHandler.SetStatus(w, r, "active")
		})
		ar.Post("/admin/clinics/{id}/reset-owner-password", adminHandler.ResetOwnerPassword)
		ar.Get("/admin/clinics/{id}/backup", adminHandler.DownloadBackup)
		ar.Delete("/admin/clinics/{id}", adminHandler.DeleteClinic)
	})

	// Protected Clinic API Route Group (Identified by X-Clinic-Id + X-Clinic-Key)
	r.Group(func(cr chi.Router) {
		cr.Use(middleware.RequireTenant(controlDB, tenantCache))

		// Public Auth Endpoints for the Clinic
		cr.Post("/api/clinic/auth/login", authHandler.Login)
		cr.Post("/api/clinic/auth/refresh", authHandler.Refresh)
		cr.Post("/api/clinic/auth/logout", authHandler.Logout)

		// Patient Portal Public & Authenticated Endpoints
		cr.Post("/api/clinic/portal/auth", patientPortalHandler.Auth)
		cr.Group(func(pr chi.Router) {
			pr.Use(middleware.RequirePatientAuth(cfg.JWTSecret))
			pr.Get("/api/clinic/portal/summary", patientPortalHandler.GetSummary)
			pr.Post("/api/clinic/portal/appointments/{id}/cancel", patientPortalHandler.CancelAppointment)
			pr.Get("/api/clinic/portal/chat/doctors", chatHandler.PortalListDoctors)
			pr.Get("/api/clinic/portal/chat/messages", chatHandler.PortalListMessages)
			pr.Post("/api/clinic/portal/chat/messages", chatHandler.PortalSendMessage)
		})

		// Verification ping
		cr.Get("/api/clinic/ping", func(w http.ResponseWriter, r *http.Request) {
			t, _ := middleware.TenantFromContext(r.Context())
			tdb, _ := middleware.TenantDBFromContext(r.Context())

			err := tdb.Write(r.Context(), func(db *sql.DB) error {
				_, err := db.ExecContext(r.Context(), "PRAGMA user_version")
				return err
			})
			if err != nil {
				response.Error(w, http.StatusInternalServerError, "DB_WRITE_FAILED", err.Error())
				return
			}

			response.JSON(w, http.StatusOK, map[string]any{
				"clinic_id":     t.ID,
				"clinic_slug":   t.Slug,
				"clinic_name":   t.Name,
				"plan":          t.Plan,
				"status":        t.Status,
				"authenticated": true,
			})
		})

		// Authenticated Routes (Requires Valid JWT Access Token for this Clinic)
		cr.Group(func(ar chi.Router) {
			ar.Use(middleware.RequireAuth(cfg.JWTSecret))

			// Account
			ar.Post("/api/clinic/auth/change-password", authHandler.ChangePassword)

			// 1. Patients & Balances
			ar.Get("/api/clinic/patients", patientHandler.List)
			ar.Get("/api/clinic/patients/{id}", patientHandler.Get)
			ar.Post("/api/clinic/patients", patientHandler.Create)
			ar.Patch("/api/clinic/patients/{id}", patientHandler.Update)
			ar.Delete("/api/clinic/patients/{id}", patientHandler.Delete)
			ar.Get("/api/clinic/patients/{id}/balance", billingHandler.GetPatientBalance)

			// Patient File Attachments
			ar.Post("/api/clinic/patients/{id}/files", fileHandler.Upload)
			ar.Get("/api/clinic/patients/{id}/files", fileHandler.ListByPatient)
			ar.Get("/api/clinic/files/{id}/download", fileHandler.Download)
			ar.Delete("/api/clinic/files/{id}", fileHandler.Delete)

			// 2. Doctors & Availability
			ar.Get("/api/clinic/doctors", doctorHandler.List)
			ar.Post("/api/clinic/doctors", doctorHandler.Create)
			ar.Delete("/api/clinic/doctors/{id}", doctorHandler.Delete)
			ar.Get("/api/clinic/doctors/{id}/schedule", doctorHandler.GetSchedule)
			ar.Put("/api/clinic/doctors/{id}/schedule", doctorHandler.SetSchedule)
			ar.Get("/api/clinic/doctors/{id}/leaves", doctorHandler.GetLeaves)
			ar.Post("/api/clinic/doctors/{id}/leaves", doctorHandler.AddLeave)
			ar.Delete("/api/clinic/doctors/{id}/leaves/{leave_id}", doctorHandler.DeleteLeave)

			// 3. Services
			ar.Get("/api/clinic/services", serviceHandler.List)
			ar.Post("/api/clinic/services", serviceHandler.Create)
			ar.Patch("/api/clinic/services/{id}", serviceHandler.Update)
			ar.Delete("/api/clinic/services/{id}", serviceHandler.Delete)

			// 4. Appointments & Slots
			ar.Get("/api/clinic/appointments/slots", appointmentHandler.GetSlots)
			ar.Get("/api/clinic/appointments", appointmentHandler.List)
			ar.Post("/api/clinic/appointments", appointmentHandler.Create)
			ar.Patch("/api/clinic/appointments/{id}", appointmentHandler.Update)
			ar.Post("/api/clinic/appointments/{id}/approve", appointmentHandler.Approve)

			// Practice Settings & Sent Emails
			ar.Get("/api/clinic/settings", settingsHandler.Get)
			ar.Put("/api/clinic/settings", settingsHandler.Update)
			ar.Post("/api/clinic/settings/test-email", settingsHandler.SendTestEmail)
			ar.Get("/api/clinic/emails", settingsHandler.ListEmails)

			// Role-Isolated Patient <-> Doctor & Patient <-> Staff Chat
			ar.Get("/api/clinic/chat/members", chatHandler.GetMembers)
			ar.Get("/api/clinic/chat/messages", chatHandler.ListMessages)
			ar.Post("/api/clinic/chat/messages", chatHandler.SendMessage)
			ar.Get("/api/clinic/chat/patients", chatHandler.ListPatients)
			ar.Get("/api/clinic/chat/patient-messages", chatHandler.ListClinicPatientMessages)
			ar.Post("/api/clinic/chat/patient-messages", chatHandler.SendClinicPatientMessage)

			// 5. Walk-in Queue
			ar.Get("/api/clinic/queue", queueHandler.List)
			ar.Post("/api/clinic/queue/token", queueHandler.IssueToken)
			ar.Patch("/api/clinic/queue/{id}", queueHandler.Update)

			// 6 & 7. Consultations (SOAP & Vitals) & Prescriptions (Doctor & Owner Only - Staff Blocked)
			ar.Group(func(dr chi.Router) {
				dr.Use(middleware.RequireRole("owner", "doctor"))
				dr.Get("/api/clinic/consultations", consultationHandler.List)
				dr.Get("/api/clinic/consultations/{id}", consultationHandler.Get)
				dr.Post("/api/clinic/consultations", consultationHandler.Create)

				dr.Get("/api/clinic/medicines", prescriptionHandler.ListMedicines)
				dr.Post("/api/clinic/medicines", prescriptionHandler.CreateMedicine)
				dr.Get("/api/clinic/prescriptions", prescriptionHandler.ListByPatient)
				dr.Get("/api/clinic/prescriptions/{id}", prescriptionHandler.Get)
				dr.Post("/api/clinic/prescriptions", prescriptionHandler.Create)
			})

			// 8. Billing, Invoices & Payments
			ar.Get("/api/clinic/invoices", billingHandler.ListInvoices)
			ar.Get("/api/clinic/invoices/{id}", billingHandler.GetInvoice)
			ar.Post("/api/clinic/invoices", billingHandler.CreateInvoice)
			ar.Post("/api/clinic/invoices/{id}/payments", billingHandler.RecordPayment)

			// 9. Reminders (WhatsApp / SMS Click-to-Send)
			ar.Get("/api/clinic/reminders", reminderHandler.List)
			ar.Post("/api/clinic/reminders/{id}/mark-sent", reminderHandler.MarkSent)

			// 10. Dashboard Analytics (60-second cached)
			ar.Get("/api/clinic/analytics/dashboard", analyticsHandler.GetDashboard)

			// 11. Row-by-Row Streaming CSV Exports
			ar.Get("/api/clinic/export/patients.csv", exportHandler.ExportPatients)
			ar.Get("/api/clinic/export/invoices.csv", exportHandler.ExportInvoices)
			ar.Get("/api/clinic/export/appointments.csv", exportHandler.ExportAppointments)

			// Owner & Doctor Staff Management
			ar.Group(func(or chi.Router) {
				or.Use(middleware.RequireRole("owner", "doctor"))

				or.Get("/api/clinic/users", userHandler.List)
				or.Post("/api/clinic/users", userHandler.Create)
				or.Patch("/api/clinic/users/{id}", userHandler.Update)
				or.Delete("/api/clinic/users/{id}", userHandler.Delete)
			})
		})
	})

	server := &http.Server{
		Addr:         ":" + cfg.Port,
		Handler:      r,
		ReadTimeout:  10 * time.Second,
		WriteTimeout: 15 * time.Second,
		IdleTimeout:  60 * time.Second,
	}

	// 8. Errgroup for Concurrency & Graceful Shutdown
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	g, gCtx := errgroup.WithContext(ctx)

	// Worker 1: HTTP Server
	g.Go(func() error {
		slog.Info("http server listening", "addr", server.Addr)
		if err := server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			return fmt.Errorf("http server: %w", err)
		}
		return nil
	})

	// Worker 2: Idle DB Closer (runs every 1 minute)
	g.Go(func() error {
		ticker := time.NewTicker(1 * time.Minute)
		defer ticker.Stop()

		for {
			select {
			case <-gCtx.Done():
				return nil
			case <-ticker.C:
				closed := tenantCache.CloseIdle(10 * time.Minute)
				if closed > 0 {
					slog.Info("idle db handles closed", "count", closed)
				}
			}
		}
	})

	// Worker 3: Graceful Shutdown Monitor
	g.Go(func() error {
		<-gCtx.Done()
		slog.Info("shutdown signal received; draining connections...")

		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()

		if err := server.Shutdown(shutdownCtx); err != nil {
			slog.Error("server forced to shutdown", "err", err)
		}

		tenantCache.CloseAll()
		slog.Info("tenant handles and resources closed cleanly")
		return nil
	})

	if err := g.Wait(); err != nil && !errors.Is(err, context.Canceled) {
		slog.Error("service exited with error", "err", err)
		os.Exit(1)
	}

	slog.Info("service stopped gracefully")
}

func seedDemoTenant(controlDB *control.DB, tenantCache *tenant.Cache) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	// Seed super-admin user in control.db if no admin exists
	var adminCount int
	_ = controlDB.DB().QueryRowContext(ctx, `SELECT COUNT(1) FROM admin_users`).Scan(&adminCount)
	if adminCount == 0 {
		hash, err := auth.HashPassword("supersecretadmin123")
		if err == nil {
			_, err = controlDB.CreateAdminUser(ctx, "admin@docentry.com", hash)
			if err == nil {
				slog.Info("seeded default super-admin", "email", "admin@docentry.com", "password", "supersecretadmin123")
			}
		}
	}

	// Only seed demo clinic when the control database has zero tenants
	var tenantCount int
	_ = controlDB.DB().QueryRowContext(ctx, `SELECT COUNT(1) FROM tenants`).Scan(&tenantCount)
	if tenantCount > 0 {
		return
	}

	_, err := controlDB.GetTenantByID(ctx, "clinic_demo")
	if errors.Is(err, control.ErrTenantNotFound) {
		_, err := controlDB.CreateTenant(ctx,
			"clinic_demo",
			"demo-clinic",
			"Demo General Hospital",
			"demo_key_secret_123",
			"*",
			"pro",
		)
		if err != nil {
			slog.Warn("could not seed demo clinic", "err", err)
			return
		}
		slog.Info("seeded demo clinic", "id", "clinic_demo", "slug", "demo-clinic", "key", "demo_key_secret_123")
	}

	// Seed demo owner and doctor in clinic DB
	tdb, err := tenantCache.Get(ctx, "demo-clinic")
	if err == nil {
		var count int
		_ = tdb.DB().QueryRowContext(ctx, `SELECT COUNT(1) FROM users WHERE email = 'owner@clinic.com'`).Scan(&count)
		if count == 0 {
			hashed, _ := auth.HashPassword("Password123!")
			_ = tdb.Write(ctx, func(db *sql.DB) error {
				_, err := db.ExecContext(ctx, `
					INSERT INTO users (id, name, email, password_hash, role)
					VALUES ('usr_owner_demo', 'Dr. Sarah Smith', 'owner@clinic.com', ?, 'owner')
				`, hashed)
				return err
			})
			slog.Info("seeded demo owner user", "email", "owner@clinic.com", "password", "Password123!", "role", "owner")
		}

		var docCount int
		_ = tdb.DB().QueryRowContext(ctx, `SELECT COUNT(1) FROM users WHERE email = 'doctor@clinic.com'`).Scan(&docCount)
		if docCount == 0 {
			docHashed, _ := auth.HashPassword("DoctorPass123!")
			_ = tdb.Write(ctx, func(db *sql.DB) error {
				_, err := db.ExecContext(ctx, `
					INSERT INTO users (id, name, email, password_hash, role)
					VALUES ('usr_doc_demo', 'Dr. John Watson', 'doctor@clinic.com', ?, 'doctor')
				`, docHashed)
				if err != nil {
					return err
				}
				_, err = db.ExecContext(ctx, `
					INSERT INTO doctor_profiles (user_id, specialization, license_number, bio, consultation_fee_cents)
					VALUES ('usr_doc_demo', 'General Medicine', 'LIC-109283', 'Family medicine and preventative health', 5000)
				`)
				if err != nil {
					return err
				}
				for day := 1; day <= 5; day++ {
					_, _ = db.ExecContext(ctx, `
						INSERT INTO doctor_schedules (id, doctor_id, day_of_week, start_time, end_time, slot_duration_minutes, is_active)
						VALUES (?, 'usr_doc_demo', ?, '09:00', '17:00', 15, 1)
					`, fmt.Sprintf("sch_demo_%d", day), day)
				}
				return nil
			})
			slog.Info("seeded demo doctor user", "email", "doctor@clinic.com", "password", "DoctorPass123!", "role", "doctor")
		}
	}
}

func handleAdminCLI(cfg *config.Config) {
	if len(os.Args) < 3 || os.Args[2] != "create" {
		fmt.Fprintf(os.Stderr, "Usage: %s admin create --email <admin@email.com> --password <password>\n", os.Args[0])
		os.Exit(1)
	}

	fs := flag.NewFlagSet("admin create", flag.ExitOnError)
	email := fs.String("email", "", "Admin email address")
	password := fs.String("password", "", "Admin password")
	_ = fs.Parse(os.Args[3:])

	if *email == "" || *password == "" {
		fmt.Fprintf(os.Stderr, "Error: both --email and --password are required\n")
		fs.Usage()
		os.Exit(1)
	}

	controlDB, err := control.Open(cfg.ControlDBPath())
	if err != nil {
		fmt.Fprintf(os.Stderr, "Error opening control DB: %v\n", err)
		os.Exit(1)
	}
	defer controlDB.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	// Check if already exists
	_, err = controlDB.GetAdminUserByEmail(ctx, *email)
	if err == nil {
		fmt.Fprintf(os.Stderr, "Error: Admin user with email %s already exists\n", *email)
		os.Exit(1)
	}

	hash, err := auth.HashPassword(*password)
	if err != nil {
		fmt.Fprintf(os.Stderr, "Error hashing password: %v\n", err)
		os.Exit(1)
	}

	admin, err := controlDB.CreateAdminUser(ctx, *email, hash)
	if err != nil {
		fmt.Fprintf(os.Stderr, "Error creating admin user: %v\n", err)
		os.Exit(1)
	}

	_ = controlDB.RecordAdminAudit(ctx, admin.ID, "CLI_CREATE", "admin_user", admin.ID, "Admin created via CLI", "127.0.0.1")

	fmt.Println("==================================================")
	fmt.Printf("✅ Super-admin user created successfully!\n")
	fmt.Printf("  ID:    %s\n", admin.ID)
	fmt.Printf("  Email: %s\n", admin.Email)
	fmt.Printf("  Role:  %s\n", admin.Role)
	fmt.Println("==================================================")
	os.Exit(0)
}
