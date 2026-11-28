import React, { useState, useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  Calendar,
  Clock,
  Plus,
  CheckCircle2,
  XCircle,
  Mail,
  MessageSquare,
  Copy,
  Check,
  Search,
  UserCheck,
  AlertCircle,
  Stethoscope,
  X,
  KeyRound,
} from 'lucide-react'
import { apiClient } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

interface AppointmentItem {
  id: string
  doctor_id: string
  doctor_name: string
  patient_id: string
  patient_name: string
  patient_phone: string
  patient_email?: string | null
  service_id?: string | null
  service_name?: string | null
  starts_at: string
  ends_at: string
  status: string
  approval_status: string
  notes?: string | null
}

interface DoctorItem {
  id: string
  name: string
  email: string
  specialization?: string | null
  consultation_fee_cents: number
}

interface PatientSummary {
  id: string
  name: string
  phone: string
  email?: string | null
  age?: number | null
  gender?: string | null
  blood_group?: string | null
  occupation?: string | null
}

interface ApprovalResult {
  success: boolean
  appointment_id: string
  status: string
  approval_status: string
  patient_id: string
  patient_name: string
  patient_phone: string
  patient_email?: string
  portal_password: string
  email_sent: boolean
  email_note?: string
  mailto_url?: string
  whatsapp_url?: string
  message_text?: string
}

const statusBadgeVariant = (status: string): 'warning' | 'info' | 'success' | 'destructive' | 'secondary' => {
  switch (status) {
    case 'pending':
      return 'warning'
    case 'booked':
      return 'info'
    case 'in_progress':
      return 'warning'
    case 'completed':
      return 'success'
    case 'cancelled':
    case 'no_show':
      return 'destructive'
    default:
      return 'secondary'
  }
}

const formatTimeRange = (startsAt: string, endsAt: string) => {
  const s = new Date(startsAt)
  const e = new Date(endsAt)
  if (Number.isNaN(s.getTime())) return startsAt
  const opts: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' }
  return `${s.toLocaleTimeString([], opts)}${!Number.isNaN(e.getTime()) ? ` – ${e.toLocaleTimeString([], opts)}` : ''}`
}

const formatDateLabel = (iso: string) => {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
}

export const Appointments: React.FC = () => {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const queryClient = useQueryClient()

  const todayStr = new Date().toLocaleDateString('en-CA')
  const [selectedDate, setSelectedDate] = useState(todayStr)
  const [statusFilter, setStatusFilter] = useState<string>('all')

  // Book appointment modal state (Patient ID ONLY)
  const [showBookModal, setShowBookModal] = useState(false)
  const [patientIdInput, setPatientIdInput] = useState('')
  const [patientSearchQuery, setPatientSearchQuery] = useState('')
  const [verifiedPatient, setVerifiedPatient] = useState<PatientSummary | null>(null)
  const [lookupError, setLookupError] = useState('')
  const [isLookingUp, setIsLookingUp] = useState(false)

  const [doctorId, setDoctorId] = useState('')
  const [bookDate, setBookDate] = useState(todayStr)
  const [bookTime, setBookTime] = useState('10:00')
  const [durationMins, setDurationMins] = useState(20)
  const [notes, setNotes] = useState('')

  // Approval credentials modal
  const [approvalResult, setApprovalResult] = useState<ApprovalResult | null>(null)
  const [copiedPwd, setCopiedPwd] = useState(false)

  // Daily schedule appointments
  const { data: dayAppointments = [], isLoading } = useQuery({
    queryKey: ['appointments', selectedDate],
    queryFn: () =>
      apiClient<AppointmentItem[]>(
        `/api/clinic/appointments?date=${encodeURIComponent(selectedDate)}`
      ),
  })

  // Global pending online requests across all dates
  const { data: pendingRequests = [], isLoading: isLoadingPending } = useQuery({
    queryKey: ['appointments', 'pending'],
    queryFn: () => apiClient<AppointmentItem[]>('/api/clinic/appointments?status=pending'),
  })

  // Doctors list
  const { data: doctors = [] } = useQuery({
    queryKey: ['doctors'],
    queryFn: () => apiClient<DoctorItem[]>('/api/clinic/doctors'),
  })

  // Quick searchable patient picker list for convenience when doctor types name/ID
  const { data: pickerPatients } = useQuery({
    queryKey: ['patients-picker', patientSearchQuery],
    queryFn: () =>
      apiClient<{ patients: PatientSummary[] }>(
        `/api/clinic/patients?limit=8${
          patientSearchQuery.trim() ? `&search=${encodeURIComponent(patientSearchQuery.trim())}` : ''
        }`
      ),
    enabled: showBookModal,
  })

  useEffect(() => {
    if (!doctorId && doctors.length > 0) {
      setDoctorId(doctors[0].id)
    }
  }, [doctors, doctorId])

  const lookupPatientById = async (idRaw: string) => {
    const clean = idRaw.trim().toUpperCase()
    if (!clean) {
      setVerifiedPatient(null)
      setLookupError('')
      return
    }
    setIsLookingUp(true)
    setLookupError('')
    try {
      const pat = await apiClient<PatientSummary>(
        `/api/clinic/patients/${encodeURIComponent(clean)}`
      )
      setVerifiedPatient(pat)
      setPatientIdInput(pat.id)
    } catch {
      setVerifiedPatient(null)
      setLookupError(`No registered patient found with ID "${clean}". Register patient first in Patients Directory.`)
    } finally {
      setIsLookingUp(false)
    }
  }

  // Handle ?patient_id=XXX-101 passed from Patients Directory
  useEffect(() => {
    const qpId = searchParams.get('patient_id')
    if (qpId) {
      setPatientIdInput(qpId.toUpperCase())
      setShowBookModal(true)
      lookupPatientById(qpId)
      setSearchParams({}, { replace: true })
    }
  }, [searchParams, setSearchParams])

  const createMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiClient('/api/clinic/appointments', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['appointments'] })
      queryClient.invalidateQueries({ queryKey: ['analytics-dashboard'] })
      setShowBookModal(false)
      setVerifiedPatient(null)
      setPatientIdInput('')
      setNotes('')
      toast.success('Appointment scheduled')
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Could not schedule appointment')
    },
  })

  const approveMutation = useMutation({
    mutationFn: (id: string) =>
      apiClient<ApprovalResult>(`/api/clinic/appointments/${encodeURIComponent(id)}/approve`, {
        method: 'POST',
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['appointments'] })
      queryClient.invalidateQueries({ queryKey: ['analytics-dashboard'] })
      setApprovalResult(res)
      toast.success(
        res.email_sent
          ? `Approved & emailed credentials to ${res.patient_email}`
          : `Approved booking for ${res.patient_name}`
      )
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Failed to approve appointment')
    },
  })

  const statusMutation = useMutation({
    mutationFn: ({
      id,
      status,
      cancellation_reason,
    }: {
      id: string
      status: string
      cancellation_reason?: string
    }) =>
      apiClient(`/api/clinic/appointments/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, cancellation_reason }),
      }),
    onSuccess: (_res, vars) => {
      queryClient.invalidateQueries({ queryKey: ['appointments'] })
      queryClient.invalidateQueries({ queryKey: ['analytics-dashboard'] })
      toast.success(`Appointment marked ${vars.status.replace('_', ' ')}`)
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Failed to update status')
    },
  })

  const handleBookSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!verifiedPatient) {
      toast.error('Enter and verify a registered Patient ID first')
      return
    }
    const startDt = new Date(`${bookDate}T${bookTime}:00`)
    if (Number.isNaN(startDt.getTime())) {
      toast.error('Invalid appointment date or time')
      return
    }
    const endDt = new Date(startDt.getTime() + durationMins * 60_000)

    createMutation.mutate({
      doctor_id: doctorId || undefined,
      patient_id: verifiedPatient.id,
      starts_at: startDt.toISOString(),
      ends_at: endDt.toISOString(),
      notes: notes.trim() || undefined,
    })
  }

  const filteredAppointments =
    statusFilter === 'pending'
      ? pendingRequests
      : dayAppointments.filter((a) => (statusFilter === 'all' ? true : a.status === statusFilter))

  const handleCopyCredentials = async () => {
    if (!approvalResult) return
    const text = `Patient ID: ${approvalResult.patient_id}\nPortal Password: ${approvalResult.portal_password}`
    try {
      await navigator.clipboard.writeText(text)
      setCopiedPwd(true)
      toast.success('Copied Patient ID & Portal Password')
      setTimeout(() => setCopiedPwd(false), 1800)
    } catch {
      toast.error('Copy failed')
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Appointments & Approvals</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Schedule visits directly using a patient&apos;s unique Patient ID, and approve incoming online booking requests.
          </p>
        </div>
        <Button
          onClick={() => {
            setShowBookModal(true)
            setLookupError('')
          }}
          className="rounded-[12px] shrink-0"
        >
          <Plus className="h-4 w-4 mr-2" />
          Schedule via Patient ID
        </Button>
      </div>

      {/* Pending Online Requests Queue */}
      {!isLoadingPending && pendingRequests.length > 0 && (
        <Card className="rounded-[12px] border-amber-500/40 bg-amber-500/5">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-5 w-5 text-amber-600 dark:text-amber-400" />
                <CardTitle className="text-base">
                  Pending Approval Requests ({pendingRequests.length})
                </CardTitle>
              </div>
              <Badge variant="warning">Action Required</Badge>
            </div>
            <CardDescription>
              Approving confirms the slot and generates Patient Portal credentials for email/WhatsApp delivery.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {pendingRequests.map((req) => (
              <div
                key={req.id}
                className="rounded-[10px] border bg-card p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge className="font-mono">{req.patient_id}</Badge>
                    <span className="font-semibold text-sm">{req.patient_name}</span>
                    <span className="text-xs text-muted-foreground">{req.patient_phone}</span>
                    {req.patient_email && (
                      <span className="text-xs text-muted-foreground">· {req.patient_email}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
                    <span className="inline-flex items-center gap-1 font-medium text-foreground">
                      <Calendar className="h-3.5 w-3.5" />
                      {formatDateLabel(req.starts_at)}
                    </span>
                    <span className="inline-flex items-center gap-1 font-medium text-foreground">
                      <Clock className="h-3.5 w-3.5" />
                      {formatTimeRange(req.starts_at, req.ends_at)}
                    </span>
                    <span>Dr. {req.doctor_name}</span>
                    {req.notes && <span>· &ldquo;{req.notes}&rdquo;</span>}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Button
                    size="sm"
                    variant="outline"
                    className="rounded-[8px] text-destructive hover:text-destructive"
                    disabled={statusMutation.isPending}
                    onClick={() =>
                      statusMutation.mutate({
                        id: req.id,
                        status: 'cancelled',
                        cancellation_reason: 'Declined by clinic',
                      })
                    }
                  >
                    <XCircle className="h-3.5 w-3.5 mr-1" />
                    Decline
                  </Button>
                  <Button
                    size="sm"
                    className="rounded-[8px]"
                    disabled={approveMutation.isPending}
                    onClick={() => approveMutation.mutate(req.id)}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />
                    {approveMutation.isPending ? 'Approving...' : 'Approve & Send Credentials'}
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Date & Status Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          {['all', 'booked', 'in_progress', 'completed', 'pending', 'cancelled'].map((st) => (
            <Button
              key={st}
              size="sm"
              variant={statusFilter === st ? 'default' : 'outline'}
              onClick={() => setStatusFilter(st)}
              className="rounded-[8px] capitalize text-xs"
            >
              {st === 'all' ? 'All Day' : st.replace('_', ' ')}
              {st === 'pending' && pendingRequests.length > 0 ? ` (${pendingRequests.length})` : ''}
            </Button>
          ))}
        </div>
        {statusFilter !== 'pending' && (
          <div className="flex items-center gap-2">
            <Input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="w-44 h-9"
            />
            {selectedDate !== todayStr && (
              <Button size="sm" variant="ghost" onClick={() => setSelectedDate(todayStr)}>
                Today
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Appointments List */}
      <Card className="rounded-[12px]">
        <CardHeader className="pb-3 border-b">
          <CardTitle className="text-base">
            {statusFilter === 'pending'
              ? 'All Pending Approval Requests'
              : `Schedule for ${new Date(`${selectedDate}T00:00:00`).toLocaleDateString(undefined, {
                  weekday: 'long',
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })}`}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-4 space-y-3">
              {[1, 2, 3].map((n) => (
                <Skeleton key={n} className="h-16 w-full rounded-lg" />
              ))}
            </div>
          ) : filteredAppointments.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <Calendar className="h-10 w-10 mx-auto text-muted-foreground/40" />
              <div>
                <p className="font-medium text-sm">No appointments for this view</p>
                <p className="text-xs text-muted-foreground mt-1">
                  Schedule an existing patient quickly using just their Patient ID.
                </p>
              </div>
              <Button size="sm" onClick={() => setShowBookModal(true)}>
                <Plus className="h-4 w-4 mr-1.5" />
                Schedule via Patient ID
              </Button>
            </div>
          ) : (
            <div className="divide-y">
              {filteredAppointments.map((apt) => (
                <div
                  key={apt.id}
                  className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-muted/30 transition-colors"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge className="font-mono text-xs">{apt.patient_id}</Badge>
                      <span className="font-semibold text-sm">{apt.patient_name}</span>
                      <Badge variant={statusBadgeVariant(apt.status)} className="capitalize">
                        {apt.status.replace('_', ' ')}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
                      <span className="inline-flex items-center gap-1 text-foreground font-medium">
                        <Clock className="h-3.5 w-3.5" />
                        {formatTimeRange(apt.starts_at, apt.ends_at)}
                      </span>
                      <span>{apt.patient_phone}</span>
                      <span>· Dr. {apt.doctor_name}</span>
                      {apt.notes && <span>· {apt.notes}</span>}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    {apt.status === 'pending' && (
                      <>
                        <Button
                          size="sm"
                          onClick={() => approveMutation.mutate(apt.id)}
                          disabled={approveMutation.isPending}
                          className="h-8 rounded-[8px]"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            statusMutation.mutate({
                              id: apt.id,
                              status: 'cancelled',
                              cancellation_reason: 'Declined by clinic',
                            })
                          }
                          className="h-8 rounded-[8px] text-destructive"
                        >
                          Decline
                        </Button>
                      </>
                    )}
                    {apt.status === 'booked' && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            statusMutation.mutate({ id: apt.id, status: 'in_progress' })
                          }
                          className="h-8 rounded-[8px]"
                        >
                          Check In
                        </Button>
                        <Button
                          size="sm"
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
                          Consult &amp; Rx
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            statusMutation.mutate({ id: apt.id, status: 'cancelled' })
                          }
                          className="h-8 rounded-[8px] text-destructive"
                        >
                          Cancel
                        </Button>
                      </>
                    )}
                    {apt.status === 'in_progress' && (
                      <>
                        <Button
                          size="sm"
                          onClick={() =>
                            navigate(
                              `/consultation?appointment_id=${encodeURIComponent(
                                apt.id
                              )}&patient_id=${encodeURIComponent(apt.patient_id)}`
                            )
                          }
                          className="h-8 rounded-[8px]"
                        >
                          Open Consultation
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            statusMutation.mutate({ id: apt.id, status: 'completed' })
                          }
                          className="h-8 rounded-[8px]"
                        >
                          Mark Done
                        </Button>
                      </>
                    )}
                    {apt.status === 'completed' && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          navigate(`/billing?patient_id=${encodeURIComponent(apt.patient_id)}`)
                        }
                        className="h-8 rounded-[8px]"
                      >
                        Generate Bill
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Book Appointment Modal (Patient ID only) */}
      {showBookModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card border rounded-[12px] shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold">Schedule Appointment by Patient ID</h2>
                <p className="text-xs text-muted-foreground">
                  Demographics &amp; contact details are automatically linked from registration.
                </p>
              </div>
              <Button size="icon" variant="ghost" onClick={() => setShowBookModal(false)}>
                <X className="h-4 w-4" />
              </Button>
            </div>

            <form onSubmit={handleBookSubmit} className="space-y-4">
              {/* Patient ID Lookup */}
              <div className="space-y-2">
                <label className="text-xs font-medium block">Patient ID *</label>
                <div className="flex gap-2">
                  <Input
                    value={patientIdInput}
                    onChange={(e) => {
                      setPatientIdInput(e.target.value.toUpperCase())
                      setVerifiedPatient(null)
                      setLookupError('')
                    }}
                    placeholder="e.g. PFH-101"
                    className="font-mono uppercase"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isLookingUp || !patientIdInput.trim()}
                    onClick={() => lookupPatientById(patientIdInput)}
                    className="shrink-0 rounded-[8px]"
                  >
                    <Search className="h-4 w-4 mr-1.5" />
                    {isLookingUp ? 'Checking...' : 'Lookup'}
                  </Button>
                </div>

                {/* Quick search/pick helper */}
                {!verifiedPatient && (
                  <div className="rounded-[8px] border bg-muted/30 p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-muted-foreground">
                        Or quick-select registered patient:
                      </span>
                      <input
                        type="text"
                        value={patientSearchQuery}
                        onChange={(e) => setPatientSearchQuery(e.target.value)}
                        placeholder="Filter by name/ID..."
                        className="text-xs px-2 py-1 rounded border bg-background w-40"
                      />
                    </div>
                    <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                      {(pickerPatients?.patients ?? []).map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setPatientIdInput(p.id)
                            setVerifiedPatient(p)
                            setLookupError('')
                          }}
                          className="text-xs px-2 py-1 rounded border bg-background hover:border-primary transition-colors cursor-pointer flex items-center gap-1.5"
                        >
                          <span className="font-mono font-bold text-primary">{p.id}</span>
                          <span>{p.name}</span>
                        </button>
                      ))}
                      {(pickerPatients?.patients ?? []).length === 0 && (
                        <span className="text-xs text-muted-foreground">
                          No patients registered yet.{' '}
                          <button
                            type="button"
                            onClick={() => navigate('/patients')}
                            className="text-primary underline cursor-pointer"
                          >
                            Register patient
                          </button>
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {lookupError && (
                  <p className="text-xs text-destructive">{lookupError}</p>
                )}

                {verifiedPatient && (
                  <div className="rounded-[10px] border border-emerald-500/30 bg-emerald-500/10 p-3 flex items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <UserCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                        <span className="font-mono text-xs font-bold">{verifiedPatient.id}</span>
                        <span className="font-semibold text-sm">{verifiedPatient.name}</span>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {[
                          verifiedPatient.phone,
                          verifiedPatient.age != null ? `${verifiedPatient.age} yrs` : null,
                          verifiedPatient.occupation,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setVerifiedPatient(null)
                        setPatientIdInput('')
                      }}
                    >
                      Change
                    </Button>
                  </div>
                )}
              </div>

              {/* Slot Timing & Doctor */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium mb-1 block">Doctor</label>
                  <select
                    value={doctorId}
                    onChange={(e) => setDoctorId(e.target.value)}
                    className="flex h-10 w-full rounded-[6px] border border-input bg-secondary px-3 text-sm"
                  >
                    {doctors.map((d) => (
                      <option key={d.id} value={d.id}>
                        Dr. {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium mb-1 block">Date *</label>
                  <Input
                    type="date"
                    value={bookDate}
                    onChange={(e) => setBookDate(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="text-xs font-medium mb-1 block">Start Time *</label>
                  <Input
                    type="time"
                    value={bookTime}
                    onChange={(e) => setBookTime(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <label className="text-xs font-medium mb-1 block">Duration</label>
                  <select
                    value={durationMins}
                    onChange={(e) => setDurationMins(Number(e.target.value))}
                    className="flex h-10 w-full rounded-[6px] border border-input bg-secondary px-3 text-sm"
                  >
                    <option value={15}>15 mins</option>
                    <option value={20}>20 mins</option>
                    <option value={30}>30 mins</option>
                    <option value={45}>45 mins</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-medium mb-1 block">Visit Reason / Notes</label>
                <Input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Chief complaint or follow-up reason"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowBookModal(false)}
                  className="rounded-[10px]"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={!verifiedPatient || createMutation.isPending}
                  className="rounded-[10px]"
                >
                  {createMutation.isPending ? 'Scheduling...' : 'Confirm Appointment'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Approval Confirmation & Portal Password Dispatch Modal */}
      {approvalResult && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card border rounded-[12px] shadow-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                <h2 className="text-lg font-bold">Appointment Approved</h2>
              </div>
              <Button size="icon" variant="ghost" onClick={() => setApprovalResult(null)}>
                <X className="h-4 w-4" />
              </Button>
            </div>

            <div className="rounded-[10px] border bg-muted/40 p-4 space-y-2.5">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Patient</span>
                <span className="font-semibold">{approvalResult.patient_name}</span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Patient ID</span>
                <span className="font-mono font-bold text-primary">{approvalResult.patient_id}</span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground flex items-center gap-1">
                  <KeyRound className="h-3.5 w-3.5" /> Portal Password
                </span>
                <span className="font-mono font-bold">{approvalResult.portal_password}</span>
              </div>
            </div>

            <p className="text-xs text-muted-foreground">
              {approvalResult.email_sent
                ? `Confirmation & login credentials were sent automatically to ${approvalResult.patient_email}.`
                : approvalResult.email_note ||
                  'SMTP email is not configured on this server. Send the approval email or WhatsApp below in one click:'}
            </p>

            <div className="flex flex-col gap-2">
              <Button variant="outline" onClick={handleCopyCredentials} className="rounded-[10px]">
                {copiedPwd ? <Check className="h-4 w-4 mr-2" /> : <Copy className="h-4 w-4 mr-2" />}
                Copy Patient ID &amp; Portal Password
              </Button>
              <div className="grid grid-cols-2 gap-2">
                {approvalResult.mailto_url && (
                  <a
                    href={approvalResult.mailto_url}
                    className="inline-flex items-center justify-center h-10 px-3 rounded-[10px] bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90"
                  >
                    <Mail className="h-4 w-4 mr-1.5" />
                    Email Patient
                  </a>
                )}
                {approvalResult.whatsapp_url && (
                  <a
                    href={approvalResult.whatsapp_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center justify-center h-10 px-3 rounded-[10px] border bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700"
                  >
                    <MessageSquare className="h-4 w-4 mr-1.5" />
                    WhatsApp
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
