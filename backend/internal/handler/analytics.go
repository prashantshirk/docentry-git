package handler

import (
	"context"
	"fmt"
	"net/http"
	"sync"
	"time"

	"github.com/prashantshirk/docentry-git/backend/internal/middleware"
	"github.com/prashantshirk/docentry-git/backend/internal/response"
	"github.com/prashantshirk/docentry-git/backend/internal/tenant"
)

type AnalyticsHandler struct {
	mu    sync.RWMutex
	cache map[string]*cachedDashboard
	ttl   time.Duration
}

type cachedDashboard struct {
	cachedAt time.Time
	data     *DashboardStats
}

func NewAnalyticsHandler() *AnalyticsHandler {
	return &AnalyticsHandler{
		cache: make(map[string]*cachedDashboard),
		ttl:   15 * time.Second,
	}
}

type RevenuePoint struct {
	Period       string `json:"period"`
	RevenueCents int    `json:"revenue_cents"`
	BilledCents  int    `json:"billed_cents"`
}

type ServiceStat struct {
	Name         string `json:"name"`
	Count        int    `json:"count"`
	RevenueCents int    `json:"revenue_cents"`
}

type DashboardStats struct {
	TodayAppointmentsTotal  int            `json:"today_appointments_total"`
	TodayAppointmentsBooked int            `json:"today_appointments_booked"`
	TodayAppointmentsInProg int            `json:"today_appointments_in_prog"`
	TodayAppointmentsDone   int            `json:"today_appointments_done"`
	TodayAppointmentsCancel int            `json:"today_appointments_cancel"`
	NoShowRatePercent       float64        `json:"no_show_rate_percent"`
	NewPatientsCount        int            `json:"new_patients_count"`
	ReturningPatientsCount  int            `json:"returning_patients_count"`
	TotalPatientsCount      int            `json:"total_patients_count"`
	RevenueLast7Days        []RevenuePoint `json:"revenue_last_7_days"`
	RevenueLast4Weeks       []RevenuePoint `json:"revenue_last_4_weeks"`
	RevenueLast6Months      []RevenuePoint `json:"revenue_last_6_months"`
	TopServices             []ServiceStat  `json:"top_services"`
	CachedAt                string         `json:"cached_at"`
}

func (h *AnalyticsHandler) GetDashboard(w http.ResponseWriter, r *http.Request) {
	tenantObj, _ := middleware.TenantFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())

	if r.URL.Query().Get("refresh") != "1" {
		h.mu.RLock()
		cached, found := h.cache[tenantObj.ID]
		if found && time.Since(cached.cachedAt) < h.ttl {
			h.mu.RUnlock()
			response.JSON(w, http.StatusOK, cached.data)
			return
		}
		h.mu.RUnlock()
	}

	stats, err := computeDashboard(r.Context(), tdb)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to compute analytics")
		return
	}

	stats.CachedAt = time.Now().UTC().Format(time.RFC3339)

	h.mu.Lock()
	h.cache[tenantObj.ID] = &cachedDashboard{
		cachedAt: time.Now(),
		data:     stats,
	}
	h.mu.Unlock()

	response.JSON(w, http.StatusOK, stats)
}

func computeDashboard(ctx context.Context, tdb *tenant.TenantDB) (*DashboardStats, error) {
	stats := &DashboardStats{
		RevenueLast7Days:   make([]RevenuePoint, 0, 7),
		RevenueLast4Weeks:  make([]RevenuePoint, 0, 4),
		RevenueLast6Months: make([]RevenuePoint, 0, 6),
		TopServices:        make([]ServiceStat, 0),
	}

	now := time.Now()
	today := now.Format("2006-01-02")

	// 1. Today's appointments breakdown
	queryToday := `
		SELECT
			COALESCE(COUNT(1), 0),
			COALESCE(SUM(CASE WHEN status = 'booked' THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN status IN ('checked_in', 'in_consult') THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END), 0)
		FROM appointments
		WHERE date(starts_at) = ? AND deleted_at IS NULL
	`
	_ = tdb.DB().QueryRowContext(ctx, queryToday, today).Scan(
		&stats.TodayAppointmentsTotal,
		&stats.TodayAppointmentsBooked,
		&stats.TodayAppointmentsInProg,
		&stats.TodayAppointmentsDone,
		&stats.TodayAppointmentsCancel,
	)

	// 2. No-Show Rate (all time)
	var totalAppts, noShows int
	_ = tdb.DB().QueryRowContext(ctx, `SELECT COALESCE(COUNT(1), 0), COALESCE(SUM(CASE WHEN status = 'no_show' THEN 1 ELSE 0 END), 0) FROM appointments WHERE deleted_at IS NULL`).Scan(&totalAppts, &noShows)
	if totalAppts > 0 {
		stats.NoShowRatePercent = float64(noShows) / float64(totalAppts) * 100.0
	}

	// 3. Patient Counts (real patients table + returning appointments)
	_ = tdb.DB().QueryRowContext(ctx, `SELECT COALESCE(COUNT(1), 0) FROM patients WHERE deleted_at IS NULL`).Scan(&stats.TotalPatientsCount)
	_ = tdb.DB().QueryRowContext(ctx, `SELECT COALESCE(COUNT(1), 0) FROM patients WHERE deleted_at IS NULL AND created_at >= date('now', '-30 days')`).Scan(&stats.NewPatientsCount)
	_ = tdb.DB().QueryRowContext(ctx, `
		SELECT COALESCE(COUNT(1), 0) FROM (
			SELECT patient_id FROM appointments WHERE deleted_at IS NULL GROUP BY patient_id HAVING COUNT(1) > 1
		)
	`).Scan(&stats.ReturningPatientsCount)

	// 4. Revenue Last 7 Days (always return all 7 days)
	paidByDay := make(map[string]int)
	if rows, err := tdb.DB().QueryContext(ctx, `
		SELECT date(created_at) as day, COALESCE(SUM(amount_cents), 0)
		FROM payments
		WHERE date(created_at) >= date('now', '-6 days')
		GROUP BY day
	`); err == nil {
		for rows.Next() {
			var day string
			var amt int
			if err := rows.Scan(&day, &amt); err == nil {
				paidByDay[day] = amt
			}
		}
		rows.Close()
	}

	billedByDay := make(map[string]int)
	if rows, err := tdb.DB().QueryContext(ctx, `
		SELECT date(created_at) as day, COALESCE(SUM(total_cents), 0)
		FROM invoices
		WHERE deleted_at IS NULL AND status != 'void' AND date(created_at) >= date('now', '-6 days')
		GROUP BY day
	`); err == nil {
		for rows.Next() {
			var day string
			var amt int
			if err := rows.Scan(&day, &amt); err == nil {
				billedByDay[day] = amt
			}
		}
		rows.Close()
	}

	for i := 6; i >= 0; i-- {
		d := now.AddDate(0, 0, -i).Format("2006-01-02")
		stats.RevenueLast7Days = append(stats.RevenueLast7Days, RevenuePoint{
			Period:       d,
			RevenueCents: paidByDay[d],
			BilledCents:  billedByDay[d],
		})
	}

	// 5. Revenue Last 4 Weeks (always return 4 weekly buckets)
	for w := 3; w >= 0; w-- {
		startDay := now.AddDate(0, 0, -(w*7 + 6)).Format("2006-01-02")
		endDay := now.AddDate(0, 0, -(w * 7)).Format("2006-01-02")
		var paidSum, billedSum int
		_ = tdb.DB().QueryRowContext(ctx, `SELECT COALESCE(SUM(amount_cents), 0) FROM payments WHERE date(created_at) BETWEEN ? AND ?`, startDay, endDay).Scan(&paidSum)
		_ = tdb.DB().QueryRowContext(ctx, `SELECT COALESCE(SUM(total_cents), 0) FROM invoices WHERE deleted_at IS NULL AND status != 'void' AND date(created_at) BETWEEN ? AND ?`, startDay, endDay).Scan(&billedSum)

		label := fmt.Sprintf("W%d (%s)", 4-w, now.AddDate(0, 0, -(w*7)).Format("02 Jan"))
		stats.RevenueLast4Weeks = append(stats.RevenueLast4Weeks, RevenuePoint{
			Period:       label,
			RevenueCents: paidSum,
			BilledCents:  billedSum,
		})
	}

	// 6. Revenue Last 6 Months (always return 6 monthly buckets)
	paidByMonth := make(map[string]int)
	if rows, err := tdb.DB().QueryContext(ctx, `
		SELECT strftime('%Y-%m', created_at) as m, COALESCE(SUM(amount_cents), 0)
		FROM payments
		WHERE date(created_at) >= date('now', '-6 months')
		GROUP BY m
	`); err == nil {
		for rows.Next() {
			var m string
			var amt int
			if err := rows.Scan(&m, &amt); err == nil {
				paidByMonth[m] = amt
			}
		}
		rows.Close()
	}

	billedByMonth := make(map[string]int)
	if rows, err := tdb.DB().QueryContext(ctx, `
		SELECT strftime('%Y-%m', created_at) as m, COALESCE(SUM(total_cents), 0)
		FROM invoices
		WHERE deleted_at IS NULL AND status != 'void' AND date(created_at) >= date('now', '-6 months')
		GROUP BY m
	`); err == nil {
		for rows.Next() {
			var m string
			var amt int
			if err := rows.Scan(&m, &amt); err == nil {
				billedByMonth[m] = amt
			}
		}
		rows.Close()
	}

	for i := 5; i >= 0; i-- {
		mDate := now.AddDate(0, -i, 0)
		ym := mDate.Format("2006-01")
		stats.RevenueLast6Months = append(stats.RevenueLast6Months, RevenuePoint{
			Period:       ym,
			RevenueCents: paidByMonth[ym],
			BilledCents:  billedByMonth[ym],
		})
	}

	// 7. Top Services
	queryTopServices := `
		SELECT s.name, COUNT(a.id) as booking_count, COALESCE(SUM(s.price_cents), 0) as total_rev
		FROM appointments a
		JOIN services s ON a.service_id = s.id
		WHERE a.status = 'completed' AND a.deleted_at IS NULL
		GROUP BY s.id
		ORDER BY booking_count DESC
		LIMIT 5
	`
	if rows, err := tdb.DB().QueryContext(ctx, queryTopServices); err == nil {
		defer rows.Close()
		for rows.Next() {
			var s ServiceStat
			if err := rows.Scan(&s.Name, &s.Count, &s.RevenueCents); err == nil {
				stats.TopServices = append(stats.TopServices, s)
			}
		}
	}

	return stats, nil
}
