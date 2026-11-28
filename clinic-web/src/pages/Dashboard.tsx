import React from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  Calendar,
  Users,
  IndianRupee,
  Clock,
  CheckCircle2,
  Plus,
  UserPlus,
  Receipt,
  Stethoscope,
  AlertCircle,
  ArrowRight,
} from 'lucide-react'
import { apiClient } from '@/lib/api'
import { clinicConfig } from '@/config/clinic'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

interface DashboardAppointment {
  id: string
  patient_id: string
  patient_name: string
  patient_phone: string
  doctor_name: string
  starts_at: string
  ends_at: string
  status: string
  approval_status: string
  notes?: string | null
}

interface AnalyticsOverview {
  today_appointments_total: number
  today_appointments_booked: number
  today_appointments_in_prog: number
  today_appointments_done: number
  total_patients_count: number
  revenue_last_7_days: { period: string; revenue_cents: number; billed_cents: number }[]
}

interface ClinicSettingsSummary {
  clinic_name: string
  doctor_name: string
}

const formatINR = (cents: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format((cents || 0) / 100)

export const Dashboard: React.FC = () => {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const todayStr = new Date().toLocaleDateString('en-CA')

  const { data: settings } = useQuery({
    queryKey: ['clinic-settings'],
    queryFn: () => apiClient<ClinicSettingsSummary>('/api/clinic/settings'),
  })

  const { data: todayAppointments = [], isLoading: isLoadingToday } = useQuery({
    queryKey: ['appointments', todayStr],
    queryFn: () =>
      apiClient<DashboardAppointment[]>(
        `/api/clinic/appointments?date=${encodeURIComponent(todayStr)}`
      ),
  })

  const { data: pendingApprovals = [], isLoading: isLoadingPending } = useQuery({
    queryKey: ['appointments', 'pending'],
    queryFn: () => apiClient<DashboardAppointment[]>('/api/clinic/appointments?status=pending'),
  })

  const { data: analytics, isLoading: isLoadingAnalytics } = useQuery({
    queryKey: ['analytics-dashboard'],
    queryFn: () => apiClient<AnalyticsOverview>('/api/clinic/analytics/dashboard'),
  })

  const quickApproveMutation = useMutation({
    mutationFn: (id: string) =>
      apiClient<{ patient_id: string; portal_password: string; email_sent: boolean }>(
        `/api/clinic/appointments/${encodeURIComponent(id)}/approve`,
        { method: 'POST' }
      ),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['appointments'] })
      queryClient.invalidateQueries({ queryKey: ['analytics-dashboard'] })
      toast.success(
        `Approved (${res.patient_id}). Portal password: ${res.portal_password}${
          res.email_sent ? ' (Email sent)' : ''
        }`
      )
    },
    onError: (err: Error) => toast.error(err.message || 'Approval failed'),
  })

  const revenueLast7Total = (analytics?.revenue_last_7_days ?? []).reduce(
    (sum, p) => sum + (p.revenue_cents || 0),
    0
  )

  const clinicTitle = settings?.clinic_name || clinicConfig.clinicName
  const doctorLabel = settings?.doctor_name || clinicConfig.doctorName

  return (
    <div className="space-y-6">
      {/* Practice Welcome Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{clinicTitle}</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Clinical workspace for {doctorLabel} ·{' '}
            {new Date().toLocaleDateString(undefined, {
              weekday: 'long',
              month: 'short',
              day: 'numeric',
            })}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Button
            variant="outline"
            onClick={() => navigate('/patients')}
            className="rounded-[12px]"
          >
            <UserPlus className="h-4 w-4 mr-1.5" />
            Register Patient
          </Button>
          <Button
            onClick={() => navigate('/appointments')}
            className="rounded-[12px]"
          >
            <Plus className="h-4 w-4 mr-1.5" />
            Schedule Appointment
          </Button>
        </div>
      </div>

      {/* Live KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="rounded-[12px]">
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardDescription>Today&apos;s Appointments</CardDescription>
            <Calendar className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            {isLoadingAnalytics ? (
              <Skeleton className="h-8 w-16" />
            ) : (
              <>
                <div className="text-2xl font-bold">{analytics?.today_appointments_total ?? 0}</div>
                <p className="text-xs text-muted-foreground mt-1">
                  {analytics?.today_appointments_done ?? 0} completed ·{' '}
                  {analytics?.today_appointments_booked ?? 0} upcoming
                </p>
              </>
            )}
          </CardContent>
        </Card>

        <Card
          className="rounded-[12px] cursor-pointer hover:border-primary/50 transition-colors"
          onClick={() => navigate('/appointments')}
        >
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardDescription>Pending Approvals</CardDescription>
            <AlertCircle className="h-4 w-4 text-amber-500" />
          </CardHeader>
          <CardContent>
            {isLoadingPending ? (
              <Skeleton className="h-8 w-16" />
            ) : (
              <>
                <div className="text-2xl font-bold">{pendingApprovals.length}</div>
                <p className="text-xs text-muted-foreground mt-1">
                  {pendingApprovals.length > 0
                    ? 'Online booking requests awaiting review'
                    : 'All booking requests reviewed'}
                </p>
              </>
            )}
          </CardContent>
        </Card>

        <Card
          className="rounded-[12px] cursor-pointer hover:border-primary/50 transition-colors"
          onClick={() => navigate('/patients')}
        >
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardDescription>Registered Patients</CardDescription>
            <Users className="h-4 w-4 text-sky-500" />
          </CardHeader>
          <CardContent>
            {isLoadingAnalytics ? (
              <Skeleton className="h-8 w-16" />
            ) : (
              <>
                <div className="text-2xl font-bold">{analytics?.total_patients_count ?? 0}</div>
                <p className="text-xs text-muted-foreground mt-1">Unique clinic IDs issued</p>
              </>
            )}
          </CardContent>
        </Card>

        <Card
          className="rounded-[12px] cursor-pointer hover:border-primary/50 transition-colors"
          onClick={() => navigate('/analytics')}
        >
          <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
            <CardDescription>7-Day Collected Revenue</CardDescription>
            <IndianRupee className="h-4 w-4 text-emerald-500" />
          </CardHeader>
          <CardContent>
            {isLoadingAnalytics ? (
              <Skeleton className="h-8 w-24" />
            ) : (
              <>
                <div className="text-2xl font-bold">{formatINR(revenueLast7Total)}</div>
                <p className="text-xs text-muted-foreground mt-1">View revenue trajectory →</p>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Main Content Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Today's Appointments + Pending Approvals */}
        <Card className="lg:col-span-8 rounded-[12px]">
          <CardHeader className="pb-3 border-b flex flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle className="text-base">Today&apos;s Clinical Schedule</CardTitle>
              <CardDescription>Real-time patient visits for today</CardDescription>
            </div>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => navigate('/appointments')}
              className="text-xs"
            >
              Open Full Calendar <ArrowRight className="h-3.5 w-3.5 ml-1" />
            </Button>
          </CardHeader>
          <CardContent className="p-0">
            {isLoadingToday ? (
              <div className="p-4 space-y-3">
                {[1, 2, 3].map((n) => (
                  <Skeleton key={n} className="h-14 w-full" />
                ))}
              </div>
            ) : todayAppointments.length === 0 && pendingApprovals.length === 0 ? (
              <div className="py-12 text-center space-y-3">
                <Calendar className="h-10 w-10 mx-auto text-muted-foreground/40" />
                <div>
                  <p className="font-medium text-sm">Your schedule is clear for today</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Register a new patient or schedule an appointment using a Patient ID.
                  </p>
                </div>
              </div>
            ) : (
              <div className="divide-y">
                {pendingApprovals.slice(0, 3).map((req) => (
                  <div
                    key={`pending-${req.id}`}
                    className="p-4 bg-amber-500/5 flex items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <Badge className="font-mono text-xs">{req.patient_id}</Badge>
                        <span className="font-semibold text-sm">{req.patient_name}</span>
                        <Badge variant="warning">Pending Approval</Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {new Date(req.starts_at).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}{' '}
                        · {req.patient_phone}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        onClick={() => quickApproveMutation.mutate(req.id)}
                        disabled={quickApproveMutation.isPending}
                        className="h-8 rounded-[8px]"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                        Approve
                      </Button>
                    </div>
                  </div>
                ))}

                {todayAppointments
                  .filter((a) => a.status !== 'pending')
                  .map((apt) => (
                    <div
                      key={apt.id}
                      className="p-4 flex items-center justify-between gap-3 hover:bg-muted/30 transition-colors"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className="font-mono text-xs">
                            {apt.patient_id}
                          </Badge>
                          <span className="font-semibold text-sm">{apt.patient_name}</span>
                          <Badge
                            variant={
                              apt.status === 'completed'
                                ? 'success'
                                : apt.status === 'cancelled'
                                ? 'destructive'
                                : 'info'
                            }
                            className="capitalize"
                          >
                            {apt.status.replace('_', ' ')}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground flex items-center gap-2">
                          <Clock className="h-3 w-3" />
                          {new Date(apt.starts_at).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                          <span>· {apt.patient_phone}</span>
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          navigate(
                            `/consultation?appointment_id=${encodeURIComponent(
                              apt.id
                            )}&patient_id=${encodeURIComponent(apt.patient_id)}`
                          )
                        }
                        className="h-8 rounded-[8px]"
                      >
                        <Stethoscope className="h-3.5 w-3.5 mr-1.5" />
                        Consult
                      </Button>
                    </div>
                  ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Quick Actions */}
        <Card className="lg:col-span-4 rounded-[12px]">
          <CardHeader className="pb-3 border-b">
            <CardTitle className="text-base">Quick Actions</CardTitle>
            <CardDescription>Daily clinical shortcuts</CardDescription>
          </CardHeader>
          <CardContent className="pt-4 space-y-2.5">
            <Button
              variant="outline"
              className="w-full justify-start rounded-[10px] h-11"
              onClick={() => navigate('/patients')}
            >
              <UserPlus className="h-4 w-4 mr-2.5 text-primary" />
              Register Patient &amp; Assign ID
            </Button>
            <Button
              variant="outline"
              className="w-full justify-start rounded-[10px] h-11"
              onClick={() => navigate('/appointments')}
            >
              <Calendar className="h-4 w-4 mr-2.5 text-primary" />
              Book Slot by Patient ID
            </Button>
            <Button
              variant="outline"
              className="w-full justify-start rounded-[10px] h-11"
              onClick={() => navigate('/billing')}
            >
              <Receipt className="h-4 w-4 mr-2.5 text-primary" />
              Generate Bill by Patient ID
            </Button>
            <Button
              variant="outline"
              className="w-full justify-start rounded-[10px] h-11"
              onClick={() => navigate('/queue')}
            >
              <Clock className="h-4 w-4 mr-2.5 text-primary" />
              Manage Walk-In Token Queue
            </Button>
            <Button
              variant="outline"
              className="w-full justify-start rounded-[10px] h-11"
              onClick={() => navigate('/settings')}
            >
              <Stethoscope className="h-4 w-4 mr-2.5 text-primary" />
              Practice Hours &amp; Rx Settings
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
