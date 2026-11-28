import React, { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  Calendar,
  FileText,
  Receipt,
  LogOut,
  Printer,
  Clock,
  ShieldCheck,
  Download,
  User,
  MapPin,
  Briefcase,
  MessageSquare,
  Send,
  Users,
  Stethoscope,
  ImagePlus,
  X,
  HeartPulse,
  ArrowRight,
  Menu,
} from 'lucide-react'
import { Input } from '@/components/ui/input'
import { apiClient, patientTokenStorage } from '@/lib/api'
import { clinicConfig, loadClinicBranding } from '@/config/clinic'
import { ClinicBrandLogo } from '@/components/ClinicBrandLogo'
import { ThemeToggle } from '@/components/ThemeToggle'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

interface PortalSummary {
  patient: {
    id: string
    name: string
    phone: string
    email?: string | null
    age?: number
    gender?: string | null
    blood_group?: string | null
    occupation?: string
    address?: string
    allergies?: string | null
    chronic_conditions?: string | null
  }
  today_queue_token: {
    has_token: boolean
    token_number: number
    status: string
    currently_serving: number
    estimated_wait_mins: number
  }
  upcoming_appointments: {
    id: string
    doctor_name: string
    service_name: string
    starts_at: string
    ends_at: string
    status: string
    approval_status: string
    notes?: string | null
  }[]
  prescriptions: {
    id: string
    doctor_name: string
    diagnosis: string
    notes?: string | null
    follow_up_date?: string | null
    created_at: string
    items: {
      medicine_name: string
      dosage: string
      frequency: string
      duration: string
      instructions: string
    }[]
  }[]
  invoices: {
    id: string
    invoice_number: string
    total_amount_cents: number
    balance_due_cents: number
    status: string
    created_at: string
  }[]
  total_outstanding_cents: number
}

const formatINR = (cents: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format((cents || 0) / 100)

export const PatientDashboard: React.FC = () => {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [printingRx, setPrintingRx] = useState<PortalSummary['prescriptions'][number] | null>(null)

  const { data: summary, isLoading, isError } = useQuery({
    queryKey: ['portal-summary'],
    queryFn: () => apiClient<PortalSummary>('/api/clinic/portal/summary'),
  })

  const cancelMutation = useMutation({
    mutationFn: (id: string) =>
      apiClient(`/api/clinic/portal/appointments/${encodeURIComponent(id)}/cancel`, {
        method: 'POST',
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['portal-summary'] })
      toast.success('Appointment cancelled')
    },
    onError: (err: Error) => toast.error(err.message || 'Unable to cancel appointment'),
  })

  const handleSignOut = () => {
    patientTokenStorage.clear()
    navigate('/portal/login', { replace: true })
  }

  const handlePrintRx = (rx: PortalSummary['prescriptions'][number]) => {
    setPrintingRx(rx)
    requestAnimationFrame(() => {
      setTimeout(() => {
        window.print()
      }, 80)
    })
  }

  // Role-isolated Patient Chat state & queries
  interface PortalChatDoctor {
    id: string
    name: string
    specialization: string
  }
  interface PortalChatMessage {
    id: string
    channel_type: 'doctor' | 'staff'
    doctor_id?: string
    sender_type: 'patient' | 'doctor' | 'staff'
    sender_name: string
    message: string
    image_data?: string
    created_at: string
  }

  const [activeTab, setActiveTab] = useState<string>('appointments')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [chatChannel, setChatChannel] = useState<'doctor' | 'staff'>('doctor')
  const [selectedDoctorId, setSelectedDoctorId] = useState('')
  const [doctorMsgInput, setDoctorMsgInput] = useState('')
  const [staffMsgInput, setStaffMsgInput] = useState('')
  const [doctorImage, setDoctorImage] = useState('')
  const [staffImage, setStaffImage] = useState('')
  const doctorFileRef = useRef<HTMLInputElement | null>(null)
  const staffFileRef = useRef<HTMLInputElement | null>(null)

  const handleChatImageSelect = (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: React.Dispatch<React.SetStateAction<string>>,
  ) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) {
      toast.error('Please choose an image file')
      return
    }
    if (file.size > 3 * 1024 * 1024) {
      toast.error('Image must be under 3MB')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') setter(reader.result)
    }
    reader.readAsDataURL(file)
  }

  const { data: chatDoctors = [] } = useQuery({
    queryKey: ['portal-chat-doctors'],
    queryFn: () => apiClient<PortalChatDoctor[]>('/api/clinic/portal/chat/doctors'),
  })

  useEffect(() => {
    if (!selectedDoctorId && chatDoctors.length > 0) {
      setSelectedDoctorId(chatDoctors[0].id)
    }
  }, [chatDoctors, selectedDoctorId])

  const { data: doctorMessages = [] } = useQuery({
    queryKey: ['portal-chat-messages', 'doctor'],
    queryFn: () => apiClient<PortalChatMessage[]>('/api/clinic/portal/chat/messages?channel=doctor'),
    refetchInterval: 8000,
  })

  const { data: staffMessages = [] } = useQuery({
    queryKey: ['portal-chat-messages', 'staff'],
    queryFn: () => apiClient<PortalChatMessage[]>('/api/clinic/portal/chat/messages?channel=staff'),
    refetchInterval: 8000,
  })

  const sendPortalMessageMutation = useMutation({
    mutationFn: (payload: {
      channel_type: 'doctor' | 'staff'
      doctor_id?: string
      message: string
      image_data?: string
    }) =>
      apiClient('/api/clinic/portal/chat/messages', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['portal-chat-messages', variables.channel_type] })
      if (variables.channel_type === 'doctor') {
        setDoctorMsgInput('')
        setDoctorImage('')
      } else {
        setStaffMsgInput('')
        setStaffImage('')
      }
    },
    onError: (err: Error) => toast.error(err.message || 'Failed to send message'),
  })

  useEffect(() => {
    loadClinicBranding()
  }, [])

  if (isLoading) {
    return (
      <div className="max-w-5xl mx-auto p-6 space-y-4">
        <Skeleton className="h-16 w-full rounded-[12px]" />
        <Skeleton className="h-64 w-full rounded-[12px]" />
      </div>
    )
  }

  if (isError || !summary) {
    return (
      <div className="max-w-md mx-auto p-8 text-center space-y-4">
        <p className="text-sm text-destructive">Session expired or unable to load your portal records.</p>
        <Button onClick={handleSignOut}>Back to Patient Login</Button>
      </div>
    )
  }

  const { patient, today_queue_token, upcoming_appointments, prescriptions, invoices, total_outstanding_cents } =
    summary
  const pf = clinicConfig.portalFeatures

  const navItems = [
    ...(pf.show_appointments ? [{ id: 'appointments', label: 'Appointments', icon: Calendar }] : []),
    ...(pf.show_prescriptions ? [{ id: 'prescriptions', label: 'Prescriptions', icon: FileText }] : []),
    ...(pf.show_billing ? [{ id: 'billing', label: 'Bills & Dues', icon: Receipt }] : []),
    { id: 'messages', label: 'Messages', icon: MessageSquare },
    { id: 'profile', label: 'Profile & Data', icon: User },
  ]

  const currentMessages = chatChannel === 'doctor' ? doctorMessages : staffMessages
  const currentMsgInput = chatChannel === 'doctor' ? doctorMsgInput : staffMsgInput
  const setCurrentMsgInput = chatChannel === 'doctor' ? setDoctorMsgInput : setStaffMsgInput
  const currentImage = chatChannel === 'doctor' ? doctorImage : staffImage
  const setCurrentImage = chatChannel === 'doctor' ? setDoctorImage : setStaffImage
  const currentFileRef = chatChannel === 'doctor' ? doctorFileRef : staffFileRef

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col md:flex-row antialiased">
      {/* Desktop Left Sidebar */}
      <aside className="print:hidden hidden md:flex flex-col w-64 border-r border-border bg-card shrink-0 sticky top-0 h-screen z-30 select-none">
        <div className="h-16 px-4 border-b border-border flex items-center gap-3">
          <ClinicBrandLogo size="sm" />
          <div className="min-w-0 flex-1">
            <p className="font-bold text-sm tracking-tight truncate">{clinicConfig.clinicName}</p>
            <p className="text-[11px] text-muted-foreground truncate">Patient Portal</p>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon
            const active = activeTab === item.id
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors cursor-pointer ${
                  active
                    ? 'bg-primary text-primary-foreground font-semibold'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground font-medium'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            )
          })}

          {pf.show_public_booking && (
            <div className="pt-3">
              <Link
                to="/book"
                className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-xs font-semibold border border-primary/30 text-primary hover:bg-primary/10 transition-colors"
              >
                <Calendar className="h-3.5 w-3.5" />
                Book Appointment
              </Link>
            </div>
          )}
        </nav>

        <div className="p-3 border-t border-border space-y-3">
          <div className="px-2.5 py-2 rounded-lg bg-muted/40 border border-border/60">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold truncate">{patient.name}</p>
              <Badge variant="outline" className="font-mono text-[10px] px-1.5 py-0">
                {patient.id}
              </Badge>
            </div>
            {patient.blood_group && (
              <p className="text-[11px] text-muted-foreground mt-0.5 flex items-center gap-1">
                <HeartPulse className="h-3 w-3 text-rose-500" />
                Blood Group: {patient.blood_group}
              </p>
            )}
          </div>

          <div className="flex items-center justify-between gap-2">
            <ThemeToggle />
            <Button
              size="sm"
              variant="ghost"
              onClick={handleSignOut}
              className="text-xs text-muted-foreground hover:text-destructive"
            >
              <LogOut className="h-3.5 w-3.5 mr-1.5" />
              Sign Out
            </Button>
          </div>
        </div>
      </aside>

      {/* Mobile Topbar */}
      <header className="print:hidden md:hidden sticky top-0 z-30 h-14 px-4 border-b border-border bg-card flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <ClinicBrandLogo size="sm" />
          <div className="min-w-0">
            <p className="font-bold text-sm truncate">{patient.name}</p>
            <p className="text-[10px] text-muted-foreground font-mono">{patient.id}</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <ThemeToggle />
          <Button
            size="icon"
            variant="ghost"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-label="Toggle menu"
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </Button>
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="print:hidden md:hidden fixed inset-x-0 top-14 bottom-0 z-20 bg-background/95 backdrop-blur-md p-4 space-y-1.5 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon
            const active = activeTab === item.id
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id)
                  setMobileMenuOpen(false)
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  active ? 'bg-primary text-primary-foreground font-semibold' : 'text-muted-foreground hover:bg-muted'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </button>
            )
          })}
          {pf.show_public_booking && (
            <Link
              to="/book"
              onClick={() => setMobileMenuOpen(false)}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-semibold text-primary hover:bg-primary/10"
            >
              <Calendar className="h-4 w-4" />
              <span>Book Appointment</span>
            </Link>
          )}
          <div className="pt-4 border-t border-border">
            <Button size="sm" variant="outline" onClick={handleSignOut} className="w-full text-destructive">
              <LogOut className="h-4 w-4 mr-1.5" />
              Sign Out
            </Button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main
        className={
          activeTab === 'messages'
            ? 'print:hidden flex-1 min-w-0 h-[calc(100vh-3.5rem)] md:h-screen flex flex-col overflow-hidden'
            : 'print:hidden flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-5xl w-full mx-auto space-y-6'
        }
      >
        {activeTab === 'appointments' && (
          <>
            {/* Welcome Banner */}
            <div className="rounded-[16px] border bg-gradient-to-r from-primary/10 via-card to-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="font-bold text-xl tracking-tight">Welcome back, {patient.name}</h1>
              <Badge className="font-mono">{patient.id}</Badge>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              {clinicConfig.clinicName} · Personal Health Hub
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setActiveTab('messages')}
              className="rounded-[10px] gap-1.5"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Message Clinic
            </Button>
          </div>
        </div>

        {/* Interactive Summary & Quick-Action Tiles */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => setActiveTab('appointments')}
            className="text-left rounded-[14px] border border-primary/50 ring-1 ring-primary/20 bg-card hover:border-primary/40 p-4 transition-all cursor-pointer group"
          >
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Upcoming Visits</span>
              <Calendar className="h-4 w-4 text-primary" />
            </div>
            <div className="text-2xl font-bold mt-1.5">{upcoming_appointments.length}</div>
            <div className="text-[11px] text-primary mt-1 flex items-center gap-1 group-hover:underline">
              View schedule <ArrowRight className="h-3 w-3" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('prescriptions')}
            className="text-left rounded-[14px] border bg-card hover:border-primary/40 p-4 transition-all cursor-pointer group"
          >
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Prescriptions</span>
              <FileText className="h-4 w-4 text-primary" />
            </div>
            <div className="text-2xl font-bold mt-1.5">{prescriptions.length}</div>
            <div className="text-[11px] text-primary mt-1 flex items-center gap-1 group-hover:underline">
              View &amp; print Rx <ArrowRight className="h-3 w-3" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('billing')}
            className="text-left rounded-[14px] border bg-card hover:border-primary/40 p-4 transition-all cursor-pointer group"
          >
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Outstanding Dues</span>
              <Receipt className="h-4 w-4 text-primary" />
            </div>
            <div className="text-2xl font-bold mt-1.5">{formatINR(total_outstanding_cents || 0)}</div>
            <div className="text-[11px] text-primary mt-1 flex items-center gap-1 group-hover:underline">
              View {invoices.length} invoice{invoices.length === 1 ? '' : 's'} <ArrowRight className="h-3 w-3" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('messages')}
            className="text-left rounded-[14px] border bg-card hover:border-primary/40 p-4 transition-all cursor-pointer group"
          >
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Clinic Messages</span>
              <MessageSquare className="h-4 w-4 text-primary" />
            </div>
            <div className="text-2xl font-bold mt-1.5">{doctorMessages.length + staffMessages.length}</div>
            <div className="text-[11px] text-primary mt-1 flex items-center gap-1 group-hover:underline">
              Message doctor / staff <ArrowRight className="h-3 w-3" />
            </div>
          </button>
        </div>
          </>
        )}

        {/* Live Token Banner if issued today */}
        {pf.show_queue_token && today_queue_token?.has_token && (
          <Card className="rounded-[12px] border-primary/30 bg-primary/5">
            <CardContent className="pt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-primary">
                  Today&apos;s OPD Queue Token
                </div>
                <div className="text-2xl font-bold mt-0.5">
                  Token #{today_queue_token.token_number}
                </div>
                <p className="text-xs text-muted-foreground">
                  Currently serving: Token #{today_queue_token.currently_serving} · Est. wait:{' '}
                  {today_queue_token.estimated_wait_mins} mins
                </p>
              </div>
              <Badge variant="info" className="capitalize self-start sm:self-center">
                {today_queue_token.status.replace('_', ' ')}
              </Badge>
            </CardContent>
          </Card>
        )}

        {/* Active Section Views */}
        {activeTab === 'appointments' && pf.show_appointments && (
            <Card className="rounded-[12px]">
              <CardHeader>
                <CardTitle className="text-base">Your Appointments</CardTitle>
                <CardDescription>
                  Track approval status and upcoming consultation times.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {upcoming_appointments.length === 0 ? (
                  <div className="py-8 text-center text-sm text-muted-foreground space-y-3">
                    <p>No upcoming or recent appointments on file.</p>
                    <Link to="/book">
                      <Button size="sm">Book an Appointment</Button>
                    </Link>
                  </div>
                ) : (
                  upcoming_appointments.map((apt) => {
                    const isPending = apt.status === 'pending' || apt.approval_status === 'pending'
                    return (
                      <div
                        key={apt.id}
                        className="p-4 rounded-[10px] border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-sm">Dr. {apt.doctor_name}</span>
                            <Badge variant={isPending ? 'warning' : apt.status === 'completed' ? 'success' : 'info'}>
                              {isPending
                                ? 'Pending Doctor Approval'
                                : apt.status === 'booked'
                                ? 'Confirmed'
                                : apt.status}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                            <Clock className="h-3.5 w-3.5" />
                            {new Date(apt.starts_at).toLocaleString([], {
                              weekday: 'short',
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                            {apt.notes ? ` · ${apt.notes}` : ''}
                          </p>
                        </div>

                        {(apt.status === 'booked' || isPending) && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="text-destructive rounded-[8px] shrink-0"
                            disabled={cancelMutation.isPending}
                            onClick={() => cancelMutation.mutate(apt.id)}
                          >
                            Cancel Visit
                          </Button>
                        )}
                      </div>
                    )
                  })
                )}
              </CardContent>
            </Card>
        )}

        {/* Prescriptions Section */}
        {activeTab === 'prescriptions' && pf.show_prescriptions && (
            <Card className="rounded-[12px]">
              <CardHeader>
                <CardTitle className="text-base">Prescriptions &amp; Treatment Plans</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {prescriptions.length === 0 ? (
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    No prescriptions issued yet.
                  </p>
                ) : (
                  prescriptions.map((rx) => (
                    <div key={rx.id} className="rounded-[10px] border p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div>
                          <div className="font-semibold text-sm">{rx.diagnosis}</div>
                          <div className="text-xs text-muted-foreground">
                            Dr. {rx.doctor_name} · {new Date(rx.created_at).toLocaleDateString()}
                          </div>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handlePrintRx(rx)}
                          className="h-8 rounded-[8px]"
                        >
                          <Printer className="h-3.5 w-3.5 mr-1.5" />
                          Print Rx
                        </Button>
                      </div>
                      <div className="divide-y rounded-[8px] border bg-muted/20">
                        {rx.items.map((item, i) => (
                          <div key={i} className="p-2.5 flex justify-between text-xs gap-2">
                            <div>
                              <span className="font-semibold">{item.medicine_name}</span>{' '}
                              <span className="text-muted-foreground">{item.dosage}</span>
                            </div>
                            <div className="text-right text-muted-foreground">
                              {item.frequency} · {item.duration} ({item.instructions})
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
        )}

        {/* Billing Section */}
        {activeTab === 'billing' && pf.show_billing && (
            <Card className="rounded-[12px]">
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle className="text-base">Invoices &amp; Payments</CardTitle>
                  <CardDescription>Outstanding Balance: {formatINR(total_outstanding_cents)}</CardDescription>
                </div>
                <Badge variant={total_outstanding_cents === 0 ? 'success' : 'warning'}>
                  {total_outstanding_cents === 0 ? 'All Settled' : `Due ${formatINR(total_outstanding_cents)}`}
                </Badge>
              </CardHeader>
              <CardContent className="space-y-3">
                {invoices.length === 0 ? (
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    No invoices generated yet.
                  </p>
                ) : (
                  invoices.map((inv) => (
                    <div
                      key={inv.id}
                      className="p-3.5 rounded-[10px] border flex items-center justify-between text-sm"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-xs">{inv.invoice_number}</span>
                          <Badge variant={inv.status === 'paid' ? 'success' : 'warning'} className="capitalize">
                            {inv.status}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {new Date(inv.created_at).toLocaleDateString()}
                        </p>
                      </div>
                      <div className="text-right">
                        <div className="font-bold">{formatINR(inv.total_amount_cents)}</div>
                        {inv.balance_due_cents > 0 && (
                          <div className="text-xs text-destructive">
                            Due: {formatINR(inv.balance_due_cents)}
                          </div>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
        )}

        {/* Role-Isolated Full-Screen Chat Workspace */}
        {activeTab === 'messages' && (
          <div className="flex-1 flex flex-col h-full min-h-0">
            {/* Chat Header Bar */}
            <div className="px-4 sm:px-6 py-3.5 border-b border-border bg-card flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3">
                <div className="h-9 w-9 rounded-full bg-primary/15 text-primary flex items-center justify-center shrink-0">
                  {chatChannel === 'doctor' ? (
                    <Stethoscope className="h-4 w-4" />
                  ) : (
                    <Users className="h-4 w-4" />
                  )}
                </div>
                <div>
                  <h1 className="text-sm font-bold leading-tight">
                    {chatChannel === 'doctor' ? 'Doctor Consultation Chat' : 'Staff & Reception Desk'}
                  </h1>
                  <p className="text-[11px] text-muted-foreground">
                    {chatChannel === 'doctor'
                      ? 'Private to Doctors • Front-desk staff cannot view'
                      : 'Appointments, billing & scheduling • Doctors do not see this'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 flex-wrap">
                {chatChannel === 'doctor' && chatDoctors.length > 0 && (
                  <select
                    className="h-9 px-3 rounded-lg border border-border bg-background text-xs"
                    value={selectedDoctorId}
                    onChange={(e) => setSelectedDoctorId(e.target.value)}
                  >
                    {chatDoctors.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}{d.specialization ? ` — ${d.specialization}` : ''}
                      </option>
                    ))}
                  </select>
                )}

                <div className="inline-flex p-1 rounded-lg bg-muted border border-border">
                  <button
                    type="button"
                    onClick={() => setChatChannel('doctor')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                      chatChannel === 'doctor'
                        ? 'bg-primary text-primary-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <Stethoscope className="h-3.5 w-3.5" />
                    Doctor
                  </button>
                  <button
                    type="button"
                    onClick={() => setChatChannel('staff')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                      chatChannel === 'staff'
                        ? 'bg-primary text-primary-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <Users className="h-3.5 w-3.5" />
                    Staff
                  </button>
                </div>
              </div>
            </div>

            {/* Scrollable Messages Canvas */}
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-3 bg-muted/20">
              {currentMessages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center text-xs text-muted-foreground gap-2">
                  <MessageSquare className="h-8 w-8 opacity-30" />
                  <p>
                    {chatChannel === 'doctor'
                      ? 'No clinical messages yet. Send a question or photo to your doctor below.'
                      : 'No messages yet. Ask reception about timings, appointments, or billing below.'}
                  </p>
                </div>
              ) : (
                currentMessages.map((m) => {
                  const isMine = m.sender_type === 'patient'
                  return (
                    <div key={m.id} className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                      <span className="text-[11px] text-muted-foreground mb-1 px-1">
                        {isMine ? 'You' : m.sender_name}
                      </span>
                      <div
                        className={`max-w-[75%] sm:max-w-[65%] rounded-2xl px-4 py-2.5 text-sm shadow-xs ${
                          isMine
                            ? 'bg-primary text-primary-foreground rounded-br-xs'
                            : 'bg-card border border-border text-foreground rounded-bl-xs'
                        }`}
                      >
                        {m.image_data && (
                          <a href={m.image_data} target="_blank" rel="noreferrer" className="block mb-1.5">
                            <img
                              src={m.image_data}
                              alt="Attachment"
                              className="max-h-60 rounded-lg border border-black/10 object-contain bg-white/80"
                            />
                          </a>
                        )}
                        {m.message && <p className="whitespace-pre-wrap leading-relaxed">{m.message}</p>}
                      </div>
                    </div>
                  )
                })
              )}
            </div>

            {/* Pinned Bottom Composer */}
            <div className="px-4 sm:px-6 py-3 border-t border-border bg-card shrink-0 space-y-2">
              {currentImage && (
                <div className="flex items-center gap-2">
                  <div className="relative inline-block">
                    <img src={currentImage} alt="Preview" className="h-14 w-14 object-cover rounded-lg border" />
                    <button
                      type="button"
                      onClick={() => setCurrentImage('')}
                      className="absolute -top-1.5 -right-1.5 h-5 w-5 rounded-full bg-destructive text-white flex items-center justify-center shadow"
                      aria-label="Remove image"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                  <span className="text-xs text-muted-foreground">Image ready to send</span>
                </div>
              )}
              <form
                className="flex items-center gap-2.5"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (!currentMsgInput.trim() && !currentImage) return
                  sendPortalMessageMutation.mutate({
                    channel_type: chatChannel,
                    doctor_id: chatChannel === 'doctor' ? selectedDoctorId || undefined : undefined,
                    message: currentMsgInput.trim(),
                    image_data: currentImage || undefined,
                  })
                }}
              >
                <input
                  ref={currentFileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleChatImageSelect(e, setCurrentImage)}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-10 w-10 shrink-0 rounded-full"
                  title="Attach image"
                  onClick={() => currentFileRef.current?.click()}
                >
                  <ImagePlus className="h-4 w-4" />
                </Button>
                <Input
                  placeholder={
                    chatChannel === 'doctor'
                      ? 'Message your doctor...'
                      : 'Message clinic reception / staff...'
                  }
                  value={currentMsgInput}
                  onChange={(e) => setCurrentMsgInput(e.target.value)}
                  className="text-sm h-10 rounded-full px-4"
                />
                <Button
                  type="submit"
                  size="icon"
                  className="h-10 w-10 shrink-0 rounded-full"
                  disabled={(!currentMsgInput.trim() && !currentImage) || sendPortalMessageMutation.isPending}
                >
                  <Send className="h-4 w-4" />
                </Button>
              </form>
            </div>
          </div>
        )}

        {/* Profile & DPDP Export Section */}
        {activeTab === 'profile' && (
            <Card className="rounded-[12px]">
              <CardHeader>
                <CardTitle className="text-base">Registered Demographics &amp; Health Data</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-[10px] border bg-muted/20">
                  <div>
                    <span className="text-xs text-muted-foreground block">Patient ID</span>
                    <span className="font-mono font-bold text-primary">{patient.id}</span>
                  </div>
                  <div>
                    <span className="text-xs text-muted-foreground block">Phone</span>
                    <span className="font-medium">{patient.phone}</span>
                  </div>
                  <div>
                    <span className="text-xs text-muted-foreground block">Age &amp; Gender</span>
                    <span>
                      {patient.age ? `${patient.age} yrs` : 'N/A'} ·{' '}
                      <span className="capitalize">{patient.gender || 'Unspecified'}</span>
                    </span>
                  </div>
                  <div>
                    <span className="text-xs text-muted-foreground block">Blood Group</span>
                    <span>{patient.blood_group || 'Unknown'}</span>
                  </div>
                  {patient.occupation && (
                    <div className="flex items-center gap-1.5">
                      <Briefcase className="h-3.5 w-3.5 text-muted-foreground" />
                      <span>{patient.occupation}</span>
                    </div>
                  )}
                  {patient.address && (
                    <div className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-muted-foreground" />
                      <span>{patient.address}</span>
                    </div>
                  )}
                </div>

                <div className="p-4 rounded-[10px] border flex items-center justify-between gap-4">
                  <div className="text-xs space-y-1">
                    <div className="font-semibold flex items-center gap-1.5">
                      <ShieldCheck className="h-4 w-4 text-emerald-500" />
                      Download My Health Records (DPDP Act)
                    </div>
                    <p className="text-muted-foreground">
                      Export a JSON copy of your profile, appointments, prescriptions, and billing history.
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const blob = new Blob([JSON.stringify(summary, null, 2)], {
                        type: 'application/json',
                      })
                      const url = URL.createObjectURL(blob)
                      const a = document.createElement('a')
                      a.href = url
                      a.download = `health-records-${patient.id}.json`
                      document.body.appendChild(a)
                      a.click()
                      URL.revokeObjectURL(url)
                      document.body.removeChild(a)
                    }}
                    className="shrink-0"
                  >
                    <Download className="h-3.5 w-3.5 mr-1.5" />
                    Export JSON
                  </Button>
                </div>
              </CardContent>
            </Card>
        )}
      </main>

      {/* Print-Only Rx Letterhead */}
      {printingRx && (
        <div className="hidden print:block p-8 bg-white text-black max-w-3xl mx-auto font-sans">
          <div className="border-b-2 border-black pb-4 flex justify-between">
            <div>
              <h1 className="text-2xl font-bold">{clinicConfig.clinicName}</h1>
              <p className="text-xs text-neutral-600">{clinicConfig.address}</p>
            </div>
            <div className="text-right">
              <h2 className="text-lg font-bold">Dr. {printingRx.doctor_name}</h2>
              <p className="text-xs font-mono">Reg: {clinicConfig.regNumber}</p>
            </div>
          </div>
          <div className="py-3 border-b border-neutral-300 text-xs flex justify-between">
            <span>
              Patient: <strong>{patient.name}</strong> ({patient.id})
            </span>
            <span>Date: {new Date(printingRx.created_at).toLocaleDateString()}</span>
          </div>
          <div className="py-4">
            <p className="text-xs mb-2">
              <strong>Diagnosis:</strong> {printingRx.diagnosis}
            </p>
            <table className="w-full text-xs border border-neutral-300">
              <thead className="bg-neutral-100 border-b border-neutral-300">
                <tr>
                  <th className="p-2 text-left">Medicine</th>
                  <th className="p-2 text-left">Dosage</th>
                  <th className="p-2 text-left">Frequency</th>
                  <th className="p-2 text-left">Duration</th>
                  <th className="p-2 text-left">Instructions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {printingRx.items.map((item, idx) => (
                  <tr key={idx}>
                    <td className="p-2 font-semibold">{item.medicine_name}</td>
                    <td className="p-2">{item.dosage}</td>
                    <td className="p-2">{item.frequency}</td>
                    <td className="p-2">{item.duration}</td>
                    <td className="p-2">{item.instructions}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
