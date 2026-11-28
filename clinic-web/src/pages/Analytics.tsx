import React, { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { RefreshCw, TrendingUp, Users, Calendar, Award } from 'lucide-react'
import { apiClient } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

interface RevenuePoint {
  period: string
  revenue_cents: number
  billed_cents: number
}

interface ServiceUsage {
  service_name: string
  count: number
}

interface AnalyticsResponse {
  today_appointments_total: number
  today_appointments_booked: number
  today_appointments_in_prog: number
  today_appointments_done: number
  today_appointments_cancel: number
  no_show_rate_percent: number
  new_patients_count: number
  returning_patients_count: number
  total_patients_count: number
  revenue_last_7_days: RevenuePoint[]
  revenue_last_4_weeks: RevenuePoint[]
  revenue_last_6_months: RevenuePoint[]
  top_services: ServiceUsage[]
}

const formatINRCompact = (cents: number) => {
  const rupees = Math.round((cents || 0) / 100)
  return `₹${rupees.toLocaleString('en-IN')}`
}

const formatPeriodLabel = (period: string, range: '7d' | '4w' | '6m') => {
  if (range === '7d') {
    const d = new Date(`${period}T00:00:00`)
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })
    }
  }
  return period
}

export const Analytics: React.FC = () => {
  const [range, setRange] = useState<'7d' | '4w' | '6m'>('7d')
  const [forceRefreshKey, setForceRefreshKey] = useState(0)

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['analytics-dashboard', forceRefreshKey],
    queryFn: () =>
      apiClient<AnalyticsResponse>(
        `/api/clinic/analytics/dashboard${forceRefreshKey > 0 ? '?refresh=1' : ''}`
      ),
  })

  const revenueSeries: RevenuePoint[] =
    range === '7d'
      ? data?.revenue_last_7_days ?? []
      : range === '4w'
      ? data?.revenue_last_4_weeks ?? []
      : data?.revenue_last_6_months ?? []

  const maxBucketCents = Math.max(
    100,
    ...revenueSeries.map((pt) => Math.max(pt.revenue_cents || 0, pt.billed_cents || 0))
  )

  const totalCollectedInRange = revenueSeries.reduce((s, p) => s + (p.revenue_cents || 0), 0)
  const totalBilledInRange = revenueSeries.reduce((s, p) => s + (p.billed_cents || 0), 0)

  const totalPatients = data?.total_patients_count ?? 0
  const newPatients = data?.new_patients_count ?? 0
  const returningPatients = data?.returning_patients_count ?? 0
  const retentionPercent =
    totalPatients > 0 ? Math.round((returningPatients / totalPatients) * 100) : 0

  const todayTotal = data?.today_appointments_total ?? 0
  const todayDone = data?.today_appointments_done ?? 0
  const completionRate = todayTotal > 0 ? Math.round((todayDone / todayTotal) * 100) : 0

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Practice Analytics</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Live revenue trajectory, patient retention, and consultation volume computed from your clinic database.
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => {
            setForceRefreshKey((k) => k + 1)
            refetch()
          }}
          disabled={isFetching}
          className="rounded-[12px] shrink-0"
        >
          <RefreshCw className={`h-4 w-4 mr-2 ${isFetching ? 'animate-spin' : ''}`} />
          Refresh Metrics
        </Button>
      </div>

      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="rounded-[12px]">
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardDescription>Total Collected ({range.toUpperCase()})</CardDescription>
            <TrendingUp className="h-4 w-4 text-emerald-500" />
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <Skeleton className="h-8 w-24" />
            ) : (
              <>
                <div className="text-2xl font-bold">{formatINRCompact(totalCollectedInRange)}</div>
                <p className="text-xs text-muted-foreground mt-1">
                  of {formatINRCompact(totalBilledInRange)} billed
                </p>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-[12px]">
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardDescription>Total Registered Patients</CardDescription>
            <Users className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <Skeleton className="h-8 w-16" />
            ) : (
              <>
                <div className="text-2xl font-bold">{totalPatients}</div>
                <p className="text-xs text-muted-foreground mt-1">
                  {newPatients} new (30d) · {returningPatients} returning ({retentionPercent}%)
                </p>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-[12px]">
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardDescription>Today&apos;s Completion</CardDescription>
            <Calendar className="h-4 w-4 text-sky-500" />
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <Skeleton className="h-8 w-16" />
            ) : (
              <>
                <div className="text-2xl font-bold">
                  {todayDone} / {todayTotal}
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  {completionRate}% completed today
                </p>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-[12px]">
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardDescription>30-Day No-Show Rate</CardDescription>
            <Award className="h-4 w-4 text-amber-500" />
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <Skeleton className="h-8 w-16" />
            ) : (
              <>
                <div className="text-2xl font-bold">
                  {(data?.no_show_rate_percent ?? 0).toFixed(1)}%
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  Across scheduled appointments
                </p>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Revenue Trajectory Chart */}
      <Card className="rounded-[12px]">
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-4">
          <div>
            <CardTitle className="text-base">Revenue Trajectory</CardTitle>
            <CardDescription>
              Collected payments vs. total billed invoices over time
            </CardDescription>
          </div>
          <div className="flex items-center gap-1.5 bg-muted p-1 rounded-[10px]">
            {(
              [
                { id: '7d', label: 'Last 7 Days' },
                { id: '4w', label: 'Last 4 Weeks' },
                { id: '6m', label: 'Last 6 Months' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRange(opt.id)}
                className={`px-3 py-1.5 rounded-[8px] text-xs font-medium transition-colors cursor-pointer ${
                  range === opt.id
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </CardHeader>
        <CardContent className="pt-6">
          {isLoading ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <div className="space-y-4">
              {/* Legend */}
              <div className="flex items-center justify-end gap-4 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-primary inline-block" />
                  Collected Revenue
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-primary/25 border border-primary/40 inline-block" />
                  Billed Invoices
                </span>
              </div>

              {/* Bar Chart Canvas (Separate Y-axis column prevents any overlap) */}
              <div className="overflow-x-auto pb-2">
                <div className="min-w-[460px]">
                  <div className="flex items-stretch gap-3">
                    {/* Dedicated Y-Axis Column */}
                    <div className="w-16 shrink-0 h-52 flex flex-col justify-between text-right text-[11px] font-mono text-muted-foreground py-1">
                      <span>{formatINRCompact(maxBucketCents)}</span>
                      <span>{formatINRCompact(Math.round(maxBucketCents / 2))}</span>
                      <span>₹0</span>
                    </div>

                    {/* Bars Area */}
                    <div className="flex-1 h-52 relative flex items-end gap-3 sm:gap-5 border-b border-l border-border px-3 pt-6">
                      {/* Horizontal Gridlines */}
                      <div className="absolute inset-x-0 top-1 bottom-0 flex flex-col justify-between pointer-events-none">
                        <div className="border-t border-dashed border-border/60 w-full" />
                        <div className="border-t border-dashed border-border/60 w-full" />
                        <div className="w-full" />
                      </div>

                      {revenueSeries.map((pt) => {
                        const collectedPct = Math.round(((pt.revenue_cents || 0) / maxBucketCents) * 100)
                        const billedPct = Math.round(((pt.billed_cents || 0) / maxBucketCents) * 100)
                        return (
                          <div
                            key={pt.period}
                            className="relative z-10 flex-1 h-full flex flex-col items-center justify-end group"
                          >
                            <div className="text-[10px] sm:text-[11px] font-semibold mb-1 text-foreground/90 whitespace-nowrap">
                              {formatINRCompact(pt.revenue_cents || 0)}
                            </div>

                            <div className="w-full max-w-[44px] h-[144px] flex items-end justify-center gap-1">
                              <div
                                title={`Collected: ${formatINRCompact(pt.revenue_cents || 0)}`}
                                style={{ height: `${Math.max(4, collectedPct)}%` }}
                                className="flex-1 rounded-t-[5px] bg-primary transition-all duration-300 group-hover:bg-primary/85"
                              />
                              <div
                                title={`Billed: ${formatINRCompact(pt.billed_cents || 0)}`}
                                style={{ height: `${Math.max(4, billedPct)}%` }}
                                className="flex-1 rounded-t-[5px] bg-primary/25 border border-primary/30 transition-all duration-300"
                              />
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>

                  {/* Aligned X-Axis Labels */}
                  <div className="flex gap-3 pt-2">
                    <div className="w-16 shrink-0" />
                    <div className="flex-1 flex items-center gap-3 sm:gap-5 px-3">
                      {revenueSeries.map((pt) => (
                        <div
                          key={`${pt.period}-label`}
                          className="flex-1 text-center text-[11px] text-muted-foreground truncate"
                        >
                          {formatPeriodLabel(pt.period, range)}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Bottom Breakdown Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="rounded-[12px]">
          <CardHeader>
            <CardTitle className="text-base">Today&apos;s Appointment Breakdown</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {[
              { label: 'Booked / Confirmed', value: data?.today_appointments_booked ?? 0, variant: 'info' as const },
              { label: 'In Progress', value: data?.today_appointments_in_prog ?? 0, variant: 'warning' as const },
              { label: 'Completed', value: data?.today_appointments_done ?? 0, variant: 'success' as const },
              { label: 'Cancelled / No-Show', value: data?.today_appointments_cancel ?? 0, variant: 'destructive' as const },
            ].map((row) => (
              <div key={row.label} className="flex items-center justify-between py-1.5 border-b last:border-b-0">
                <span className="text-muted-foreground">{row.label}</span>
                <Badge variant={row.variant}>{row.value}</Badge>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="rounded-[12px]">
          <CardHeader>
            <CardTitle className="text-base">Top Consultation Services</CardTitle>
          </CardHeader>
          <CardContent>
            {(data?.top_services ?? []).length === 0 ? (
              <p className="text-sm text-muted-foreground py-6 text-center">
                No completed service appointments recorded yet.
              </p>
            ) : (
              <div className="space-y-3">
                {data!.top_services.map((svc) => (
                  <div key={svc.service_name} className="flex items-center justify-between text-sm">
                    <span className="font-medium">{svc.service_name}</span>
                    <Badge variant="secondary">{svc.count} visits</Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
