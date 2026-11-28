import React, { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Building2, Clock, ShieldCheck, Mail, Send, Plus, Trash2, Save, CheckCircle2, History, UserPlus } from 'lucide-react'
import { apiClient } from '@/lib/api'
import { loadClinicBranding, defaultPortalFeatures, type PortalFeatures } from '@/config/clinic'
import { resizeLogoFileToDataUrl } from '@/lib/imageUpload'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Skeleton } from '@/components/ui/skeleton'

interface ClinicSettingsPayload {
  clinic_name: string
  doctor_name: string
  qualification: string
  registration_no: string
  phone: string
  email: string
  address: string
  consultation_fee_cents: number
  followup_fee_cents: number
  slot_duration_mins: number
  rx_header_note: string
  rx_footer_note: string
  logo_url?: string
  brand_color?: string
  tagline?: string
  portal_features?: PortalFeatures
  brevo_api_key_hint?: string
  brevo_sender_email?: string
  brevo_configured?: boolean
}

interface EmailLogItem {
  id: string
  recipient_email: string
  recipient_name: string
  subject: string
  email_type: string
  status: string
  provider: string
  error_message: string
  patient_id: string
  created_at: string
}

interface DoctorItem {
  id: string
  name: string
  email: string
  specialization?: string
  consultation_fee_cents?: number
}

interface ScheduleDay {
  day_of_week: number
  start_time: string
  end_time: string
  slot_duration_minutes: number
  is_active: boolean
}

interface LeaveItem {
  id: string
  start_date: string
  end_date: string
  reason?: string
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

const DEFAULT_SCHEDULE: ScheduleDay[] = DAY_NAMES.map((_, idx) => ({
  day_of_week: idx,
  start_time: '09:00',
  end_time: '18:00',
  slot_duration_minutes: 20,
  is_active: idx !== 0,
}))

export const Settings: React.FC = () => {
  const queryClient = useQueryClient()

  // Practice Profile, Rx Header & Brevo Settings
  const { data: settingsData, isLoading: isLoadingSettings } = useQuery({
    queryKey: ['clinic-settings'],
    queryFn: () => apiClient<ClinicSettingsPayload>('/api/clinic/settings'),
  })

  const [profileForm, setProfileForm] = useState({
    clinic_name: '',
    doctor_name: '',
    qualification: '',
    registration_no: '',
    phone: '',
    email: '',
    address: '',
    consultation_fee_inr: '500',
    followup_fee_inr: '300',
    slot_duration_mins: '20',
    rx_header_note: '',
    rx_footer_note: '',
    logo_url: '',
    brand_color: '#ff4f00',
    tagline: '',
    portal_features: { ...defaultPortalFeatures },
    brevo_api_key: '',
    brevo_sender_email: '',
  })

  const [newDoctorForm, setNewDoctorForm] = useState({
    name: '',
    email: '',
    password: '',
    specialization: '',
    fee_inr: '500',
  })

  const [staffForm, setStaffForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'staff' as 'staff' | 'receptionist',
  })

  const [testRecipientEmail, setTestRecipientEmail] = useState('')

  useEffect(() => {
    if (settingsData) {
      setProfileForm({
        clinic_name: settingsData.clinic_name || '',
        doctor_name: settingsData.doctor_name || '',
        qualification: settingsData.qualification || '',
        registration_no: settingsData.registration_no || '',
        phone: settingsData.phone || '',
        email: settingsData.email || '',
        address: settingsData.address || '',
        consultation_fee_inr: String((settingsData.consultation_fee_cents || 0) / 100),
        followup_fee_inr: String((settingsData.followup_fee_cents || 0) / 100),
        slot_duration_mins: String(settingsData.slot_duration_mins || 20),
        rx_header_note: settingsData.rx_header_note || '',
        rx_footer_note: settingsData.rx_footer_note || '',
        logo_url: settingsData.logo_url || '',
        brand_color: settingsData.brand_color || '#ff4f00',
        tagline: settingsData.tagline || '',
        portal_features: settingsData.portal_features || { ...defaultPortalFeatures },
        brevo_api_key: '',
        brevo_sender_email: settingsData.brevo_sender_email || '',
      })
      if (!testRecipientEmail && settingsData.email) {
        setTestRecipientEmail(settingsData.email)
      }
    }
  }, [settingsData])

  const saveSettingsMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiClient('/api/clinic/settings', {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clinic-settings'] })
      loadClinicBranding()
      setProfileForm((p) => ({ ...p, brevo_api_key: '' }))
      toast.success('Settings saved successfully')
    },
    onError: (err: Error) => toast.error(err.message || 'Failed to save settings'),
  })

  const sendTestEmailMutation = useMutation({
    mutationFn: () =>
      apiClient<{ message: string }>('/api/clinic/settings/test-email', {
        method: 'POST',
        body: JSON.stringify({
          to_email: testRecipientEmail.trim(),
          brevo_api_key: profileForm.brevo_api_key.trim() || undefined,
          brevo_sender_email: profileForm.brevo_sender_email.trim() || undefined,
        }),
      }),
    onSuccess: (res) => toast.success(res.message || 'Test email sent via Brevo!'),
    onError: (err: Error) => toast.error(err.message || 'Brevo test email failed'),
  })

  const buildSettingsPayload = () => ({
    clinic_name: profileForm.clinic_name.trim(),
    doctor_name: profileForm.doctor_name.trim(),
    qualification: profileForm.qualification.trim(),
    registration_no: profileForm.registration_no.trim(),
    phone: profileForm.phone.trim(),
    email: profileForm.email.trim(),
    address: profileForm.address.trim(),
    consultation_fee_cents: Math.round((parseFloat(profileForm.consultation_fee_inr) || 0) * 100),
    followup_fee_cents: Math.round((parseFloat(profileForm.followup_fee_inr) || 0) * 100),
    slot_duration_mins: parseInt(profileForm.slot_duration_mins, 10) || 20,
    rx_header_note: profileForm.rx_header_note.trim(),
    rx_footer_note: profileForm.rx_footer_note.trim(),
    logo_url: profileForm.logo_url.trim(),
    brand_color: profileForm.brand_color.trim() || '#ff4f00',
    tagline: profileForm.tagline.trim(),
    portal_features: profileForm.portal_features,
    brevo_api_key: profileForm.brevo_api_key.trim(),
    brevo_sender_email: profileForm.brevo_sender_email.trim(),
  })

  const { data: emailLogs = [], refetch: refetchEmails } = useQuery({
    queryKey: ['clinic-email-logs'],
    queryFn: () => apiClient<EmailLogItem[]>('/api/clinic/emails'),
  })

  const createDoctorMutation = useMutation({
    mutationFn: (payload: {
      name: string
      email: string
      password?: string
      specialization?: string
      consultation_fee_cents: number
    }) =>
      apiClient('/api/clinic/doctors', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['doctors'] })
      setNewDoctorForm({ name: '', email: '', password: '', specialization: '', fee_inr: '500' })
      toast.success('Doctor added with default availability schedule')
    },
    onError: (err: Error) => toast.error(err.message || 'Failed to add doctor'),
  })

  const deleteDoctorMutation = useMutation({
    mutationFn: (id: string) =>
      apiClient(`/api/clinic/doctors/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['doctors'] })
      toast.success('Doctor removed')
    },
    onError: (err: Error) => toast.error(err.message || 'Failed to remove doctor'),
  })

  interface ClinicUserItem {
    id: string
    name: string
    email: string
    role: string
    created_at?: string
  }

  const { data: clinicUsers = [] } = useQuery({
    queryKey: ['clinic-users'],
    queryFn: () => apiClient<ClinicUserItem[]>('/api/clinic/users'),
  })
  const staffMembers = clinicUsers.filter((u) => u.role === 'staff' || u.role === 'receptionist')

  const createStaffMutation = useMutation({
    mutationFn: (payload: { name: string; email: string; password: string; role: 'staff' | 'receptionist' }) =>
      apiClient('/api/clinic/users', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clinic-users'] })
      setStaffForm({ name: '', email: '', password: '', role: 'staff' })
      toast.success('Staff member added')
    },
    onError: (err: Error) => toast.error(err.message || 'Failed to add staff member'),
  })

  const deleteStaffMutation = useMutation({
    mutationFn: (id: string) =>
      apiClient(`/api/clinic/users/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clinic-users'] })
      toast.success('Staff member removed')
    },
    onError: (err: Error) => toast.error(err.message || 'Failed to remove staff member'),
  })

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault()
    saveSettingsMutation.mutate(buildSettingsPayload())
  }

  // Working Hours & Leaves
  const { data: doctors = [] } = useQuery({
    queryKey: ['doctors'],
    queryFn: () => apiClient<DoctorItem[]>('/api/clinic/doctors'),
  })
  const [selectedDoctorId, setSelectedDoctorId] = useState('')

  useEffect(() => {
    if (!selectedDoctorId && doctors.length > 0) {
      setSelectedDoctorId(doctors[0].id)
    }
  }, [doctors, selectedDoctorId])

  const { data: remoteSchedule } = useQuery({
    queryKey: ['doctor-schedule', selectedDoctorId],
    queryFn: () =>
      apiClient<ScheduleDay[]>(`/api/clinic/doctors/${encodeURIComponent(selectedDoctorId)}/schedule`),
    enabled: Boolean(selectedDoctorId),
  })

  const [schedule, setSchedule] = useState<ScheduleDay[]>(DEFAULT_SCHEDULE)
  useEffect(() => {
    if (remoteSchedule && remoteSchedule.length > 0) {
      const merged = DEFAULT_SCHEDULE.map((def) => {
        const found = remoteSchedule.find((r) => r.day_of_week === def.day_of_week)
        return found || def
      })
      setSchedule(merged)
    }
  }, [remoteSchedule])

  const { data: leaves = [] } = useQuery({
    queryKey: ['doctor-leaves', selectedDoctorId],
    queryFn: () =>
      apiClient<LeaveItem[]>(`/api/clinic/doctors/${encodeURIComponent(selectedDoctorId)}/leaves`),
    enabled: Boolean(selectedDoctorId),
  })

  const [leaveForm, setLeaveForm] = useState({ start_date: '', end_date: '', reason: '' })

  const saveScheduleMutation = useMutation({
    mutationFn: (days: ScheduleDay[]) =>
      apiClient(`/api/clinic/doctors/${encodeURIComponent(selectedDoctorId)}/schedule`, {
        method: 'PUT',
        body: JSON.stringify(days),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['doctor-schedule', selectedDoctorId] })
      toast.success('Weekly clinic hours updated')
    },
    onError: (err: Error) => toast.error(err.message || 'Failed to update schedule'),
  })

  const addLeaveMutation = useMutation({
    mutationFn: (payload: { start_date: string; end_date: string; reason: string }) =>
      apiClient(`/api/clinic/doctors/${encodeURIComponent(selectedDoctorId)}/leaves`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['doctor-leaves', selectedDoctorId] })
      setLeaveForm({ start_date: '', end_date: '', reason: '' })
      toast.success('Holiday / Leave added')
    },
    onError: (err: Error) => toast.error(err.message || 'Failed to add leave'),
  })

  const deleteLeaveMutation = useMutation({
    mutationFn: (leaveId: string) =>
      apiClient(
        `/api/clinic/doctors/${encodeURIComponent(selectedDoctorId)}/leaves/${encodeURIComponent(
          leaveId
        )}`,
        { method: 'DELETE' }
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['doctor-leaves', selectedDoctorId] })
      toast.success('Leave removed')
    },
    onError: (err: Error) => toast.error(err.message || 'Failed to remove leave'),
  })

  // Password Update
  const [pwdForm, setPwdForm] = useState({
    current_password: '',
    new_password: '',
    confirm_password: '',
  })

  const changePwdMutation = useMutation({
    mutationFn: (payload: { current_password: string; new_password: string }) =>
      apiClient('/api/clinic/auth/change-password', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      setPwdForm({ current_password: '', new_password: '', confirm_password: '' })
      toast.success('Workstation password updated successfully')
    },
    onError: (err: Error) => toast.error(err.message || 'Password update failed'),
  })

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (pwdForm.new_password.length < 8) {
      toast.error('New password must be at least 8 characters')
      return
    }
    if (pwdForm.new_password !== pwdForm.confirm_password) {
      toast.error('New password confirmation does not match')
      return
    }
    changePwdMutation.mutate({
      current_password: pwdForm.current_password,
      new_password: pwdForm.new_password,
    })
  }

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Practice Settings</h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          Manage your clinic letterhead, consultation fees, Brevo email alerts, working hours, and password.
        </p>
      </div>

      <Tabs defaultValue="profile" className="space-y-5">
        <TabsList className="flex flex-wrap gap-1.5 h-auto p-1.5 w-full sm:w-auto">
          <TabsTrigger value="profile" className="py-2 px-3.5 gap-2 text-xs sm:text-sm">
            <Building2 className="h-4 w-4" />
            Practice &amp; Rx Header
          </TabsTrigger>
          <TabsTrigger value="email" className="py-2 px-3.5 gap-2 text-xs sm:text-sm">
            <Mail className="h-4 w-4" />
            Email Delivery (Brevo)
          </TabsTrigger>
          <TabsTrigger value="hours" className="py-2 px-3.5 gap-2 text-xs sm:text-sm">
            <Clock className="h-4 w-4" />
            Doctors &amp; Hours
          </TabsTrigger>
          <TabsTrigger value="sent-emails" className="py-2 px-3.5 gap-2 text-xs sm:text-sm">
            <History className="h-4 w-4" />
            Sent Emails
          </TabsTrigger>
          <TabsTrigger value="security" className="py-2 px-3.5 gap-2 text-xs sm:text-sm">
            <ShieldCheck className="h-4 w-4" />
            Password
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Practice Profile & Rx Letterhead */}
        <TabsContent value="profile">
          <Card className="rounded-[12px]">
            <CardHeader>
              <CardTitle>Clinic Profile &amp; Prescription Letterhead</CardTitle>
              <CardDescription>
                These details appear on printed prescriptions (Rx), billing receipts, and patient communications.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {isLoadingSettings ? (
                <div className="space-y-3">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                </div>
              ) : (
                <form onSubmit={handleSaveProfile} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="text-xs font-medium mb-1 block">Clinic / Practice Name</label>
                      <Input
                        value={profileForm.clinic_name}
                        onChange={(e) =>
                          setProfileForm({ ...profileForm, clinic_name: e.target.value })
                        }
                        placeholder="Prashant Family Healthcare"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium mb-1 block">Primary Doctor Name</label>
                      <Input
                        value={profileForm.doctor_name}
                        onChange={(e) =>
                          setProfileForm({ ...profileForm, doctor_name: e.target.value })
                        }
                        placeholder="Dr. Prashant Shirke"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium mb-1 block">Qualifications / Specialty</label>
                      <Input
                        value={profileForm.qualification}
                        onChange={(e) =>
                          setProfileForm({ ...profileForm, qualification: e.target.value })
                        }
                        placeholder="MBBS, MD (General Medicine)"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium mb-1 block">Medical Registration No.</label>
                      <Input
                        value={profileForm.registration_no}
                        onChange={(e) =>
                          setProfileForm({ ...profileForm, registration_no: e.target.value })
                        }
                        placeholder="MMC-2026-4812"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium mb-1 block">Clinic Phone</label>
                      <Input
                        value={profileForm.phone}
                        onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                        placeholder="+91 98765 43210"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium mb-1 block">Clinic Email</label>
                      <Input
                        type="email"
                        value={profileForm.email}
                        onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
                        placeholder="care@yourclinic.com"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-medium mb-1 block">Clinic Full Address</label>
                    <Input
                      value={profileForm.address}
                      onChange={(e) => setProfileForm({ ...profileForm, address: e.target.value })}
                      placeholder="102 Health Plaza, MG Road, Pune 411001"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="text-xs font-medium mb-1 block">Consultation Fee (₹)</label>
                      <Input
                        type="number"
                        min={0}
                        value={profileForm.consultation_fee_inr}
                        onChange={(e) =>
                          setProfileForm({ ...profileForm, consultation_fee_inr: e.target.value })
                        }
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium mb-1 block">Follow-Up Fee (₹)</label>
                      <Input
                        type="number"
                        min={0}
                        value={profileForm.followup_fee_inr}
                        onChange={(e) =>
                          setProfileForm({ ...profileForm, followup_fee_inr: e.target.value })
                        }
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium mb-1 block">Default Slot Duration (mins)</label>
                      <Input
                        type="number"
                        min={5}
                        max={120}
                        value={profileForm.slot_duration_mins}
                        onChange={(e) =>
                          setProfileForm({ ...profileForm, slot_duration_mins: e.target.value })
                        }
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="text-xs font-medium mb-1 block">Rx Header Tagline</label>
                      <Input
                        value={profileForm.rx_header_note}
                        onChange={(e) =>
                          setProfileForm({ ...profileForm, rx_header_note: e.target.value })
                        }
                        placeholder="e.g. By Prior Appointment Only · Mon–Sat"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium mb-1 block">Rx Footer Note</label>
                      <Input
                        value={profileForm.rx_footer_note}
                        onChange={(e) =>
                          setProfileForm({ ...profileForm, rx_footer_note: e.target.value })
                        }
                        placeholder="e.g. Valid for 7 days · Bring old reports on follow-up"
                      />
                    </div>
                  </div>

                  {/* Branding & Patient Portal Visibility Controls */}
                  <div className="pt-4 border-t border-border space-y-4">
                    <h3 className="text-sm font-semibold">Branding &amp; Patient Portal Controls</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="text-xs font-medium mb-1 block">Brand Accent Color</label>
                        <div className="flex items-center gap-2">
                          <input
                            type="color"
                            value={profileForm.brand_color}
                            onChange={(e) => setProfileForm({ ...profileForm, brand_color: e.target.value })}
                            className="h-9 w-10 rounded border border-input bg-background p-0.5 cursor-pointer"
                          />
                          <Input
                            value={profileForm.brand_color}
                            onChange={(e) => setProfileForm({ ...profileForm, brand_color: e.target.value })}
                            className="font-mono text-xs"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="text-xs font-medium mb-1 block">Login &amp; Portal Tagline</label>
                        <Input
                          value={profileForm.tagline}
                          onChange={(e) => setProfileForm({ ...profileForm, tagline: e.target.value })}
                          placeholder="Modern clinical care & digital records"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-medium block">Clinic Logo (Upload Image or URL)</label>
                      <div className="flex flex-wrap items-center gap-3">
                        {profileForm.logo_url && (
                          <img
                            src={profileForm.logo_url}
                            alt="Clinic logo"
                            className="h-11 w-11 rounded-lg object-contain bg-white border border-border p-1"
                          />
                        )}
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/svg+xml"
                          onChange={async (e) => {
                            const file = e.target.files?.[0]
                            if (!file) return
                            try {
                              const dataUrl = await resizeLogoFileToDataUrl(file)
                              setProfileForm({ ...profileForm, logo_url: dataUrl })
                              toast.success('Logo loaded — click Save Practice Settings to publish')
                            } catch (err: any) {
                              toast.error(err?.message || 'Failed to read image')
                            }
                          }}
                          className="text-xs file:mr-2 file:py-1.5 file:px-3 file:rounded-md file:border file:border-border file:text-xs file:bg-secondary cursor-pointer"
                        />
                        <Input
                          value={profileForm.logo_url}
                          onChange={(e) => setProfileForm({ ...profileForm, logo_url: e.target.value })}
                          placeholder="https://... or uploaded image"
                          className="flex-1 min-w-[200px] text-xs"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-medium mb-2 block">Patient Portal &amp; Public Visibility</label>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                        {[
                          ['show_appointments', 'Show Appointments'],
                          ['show_prescriptions', 'Show Prescriptions'],
                          ['show_billing', 'Show Billing & Receipts'],
                          ['show_queue_token', 'Show Queue Token'],
                          ['show_public_booking', 'Show Online Booking'],
                          ['portal_allow_cancel', 'Allow Patient Cancel'],
                        ].map(([key, label]) => (
                          <label
                            key={key}
                            className="flex items-center gap-2 p-2.5 rounded-lg bg-secondary/60 border border-border cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={Boolean((profileForm.portal_features as any)[key])}
                              onChange={(e) =>
                                setProfileForm({
                                  ...profileForm,
                                  portal_features: {
                                    ...profileForm.portal_features,
                                    [key]: e.target.checked,
                                  },
                                })
                              }
                              className="rounded accent-primary"
                            />
                            <span>{label}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-end pt-2">
                    <Button type="submit" disabled={saveSettingsMutation.isPending} className="rounded-[10px]">
                      <Save className="h-4 w-4 mr-2" />
                      {saveSettingsMutation.isPending ? 'Saving...' : 'Save Practice Settings'}
                    </Button>
                  </div>
                </form>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 2: Brevo Email Service Configuration */}
        <TabsContent value="email">
          <Card className="rounded-[12px]">
            <CardHeader>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <CardTitle>Brevo Transactional Email Integration</CardTitle>
                  <CardDescription>
                    Automatically email appointment confirmations &amp; Patient Portal passwords when a doctor approves a request.
                  </CardDescription>
                </div>
                <Badge variant={settingsData?.brevo_configured ? 'success' : 'warning'}>
                  {settingsData?.brevo_configured ? 'Brevo Active' : 'Not Configured'}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-6">
              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-medium mb-1 block">
                      Brevo API Key (v3)
                    </label>
                    <Input
                      type="password"
                      value={profileForm.brevo_api_key}
                      onChange={(e) =>
                        setProfileForm({ ...profileForm, brevo_api_key: e.target.value })
                      }
                      placeholder={
                        settingsData?.brevo_api_key_hint
                          ? `Saved: ${settingsData.brevo_api_key_hint} (leave blank to keep)`
                          : 'xkeysib-...'
                      }
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium mb-1 block">
                      Verified Brevo Sender Email *
                    </label>
                    <Input
                      type="email"
                      value={profileForm.brevo_sender_email}
                      onChange={(e) =>
                        setProfileForm({ ...profileForm, brevo_sender_email: e.target.value })
                      }
                      placeholder="appointments@yourdomain.com"
                    />
                  </div>
                </div>

                <div className="rounded-[10px] border bg-muted/30 p-3.5 text-xs text-muted-foreground space-y-1">
                  <div className="font-semibold text-foreground flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
                    How to get your Brevo API Key:
                  </div>
                  <p>
                    1. Sign in to Brevo → <strong>SMTP &amp; API</strong> → <strong>API Keys</strong> → Generate a new API key (<code>xkeysib-...</code>).
                  </p>
                  <p>
                    2. Add &amp; verify your sender email in Brevo → <strong>Senders, Domains &amp; IPs</strong> → <strong>Senders</strong>.
                  </p>
                </div>

                <div className="flex justify-end">
                  <Button type="submit" disabled={saveSettingsMutation.isPending} className="rounded-[10px]">
                    <Save className="h-4 w-4 mr-2" />
                    {saveSettingsMutation.isPending ? 'Saving...' : 'Save Brevo Settings'}
                  </Button>
                </div>
              </form>

              <div className="pt-4 border-t space-y-3">
                <label className="text-xs font-semibold block">Send Test Approval Email</label>
                <div className="flex flex-col sm:flex-row gap-2 max-w-lg">
                  <Input
                    type="email"
                    value={testRecipientEmail}
                    onChange={(e) => setTestRecipientEmail(e.target.value)}
                    placeholder="your-test-email@gmail.com"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!testRecipientEmail.trim() || sendTestEmailMutation.isPending}
                    onClick={() => sendTestEmailMutation.mutate()}
                    className="shrink-0 rounded-[10px]"
                  >
                    <Send className="h-4 w-4 mr-1.5" />
                    {sendTestEmailMutation.isPending ? 'Sending...' : 'Send Test Email'}
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 3: Doctors, Working Hours & Leaves */}
        <TabsContent value="hours" className="space-y-6">
          <Card className="rounded-[12px]">
            <CardHeader>
              <CardTitle>Clinic Doctors</CardTitle>
              <CardDescription>
                Add multiple doctors to your clinic. Each doctor has their own availability schedule and can be chosen by patients during online booking.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 items-end">
                <div>
                  <label className="text-xs font-medium mb-1 block">Doctor Name *</label>
                  <Input
                    placeholder="Dr. Priya Sharma"
                    value={newDoctorForm.name}
                    onChange={(e) => setNewDoctorForm({ ...newDoctorForm, name: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-xs font-medium mb-1 block">Email *</label>
                  <Input
                    type="email"
                    placeholder="priya@clinic.com"
                    value={newDoctorForm.email}
                    onChange={(e) => setNewDoctorForm({ ...newDoctorForm, email: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-xs font-medium mb-1 block">Specialization</label>
                  <Input
                    placeholder="Dermatology"
                    value={newDoctorForm.specialization}
                    onChange={(e) => setNewDoctorForm({ ...newDoctorForm, specialization: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-xs font-medium mb-1 block">Fee (₹)</label>
                  <Input
                    type="number"
                    value={newDoctorForm.fee_inr}
                    onChange={(e) => setNewDoctorForm({ ...newDoctorForm, fee_inr: e.target.value })}
                  />
                </div>
                <Button
                  type="button"
                  disabled={!newDoctorForm.name.trim() || !newDoctorForm.email.trim() || createDoctorMutation.isPending}
                  onClick={() =>
                    createDoctorMutation.mutate({
                      name: newDoctorForm.name.trim(),
                      email: newDoctorForm.email.trim(),
                      password: newDoctorForm.password.trim() || undefined,
                      specialization: newDoctorForm.specialization.trim(),
                      consultation_fee_cents: Math.round((parseFloat(newDoctorForm.fee_inr) || 500) * 100),
                    })
                  }
                  className="rounded-[10px]"
                >
                  <UserPlus className="h-4 w-4 mr-1.5" />
                  Add Doctor
                </Button>
              </div>

              {doctors.length > 0 && (
                <div className="divide-y rounded-[10px] border">
                  {doctors.map((d) => (
                    <div key={d.id} className="p-3 flex items-center justify-between text-sm">
                      <div>
                        <span className="font-semibold">Dr. {d.name}</span>
                        {d.specialization && (
                          <span className="text-xs text-muted-foreground ml-2">· {d.specialization}</span>
                        )}
                        <div className="text-xs text-muted-foreground">{d.email}</div>
                      </div>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 text-destructive"
                        title="Remove doctor"
                        onClick={() => deleteDoctorMutation.mutate(d.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="rounded-[12px]">
            <CardHeader>
              <CardTitle>Staff &amp; Receptionists (Restricted Role)</CardTitle>
              <CardDescription>
                Add front-desk or managerial staff. Staff can manage appointments, billing, and Patient ↔ Staff chats,
                but cannot access Consultation &amp; Prescriptions or Doctor ↔ Patient clinical chats.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-5 gap-3 p-3 rounded-lg bg-muted/30 border">
                <Input
                  placeholder="Staff full name *"
                  value={staffForm.name}
                  onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })}
                />
                <Input
                  placeholder="Login email *"
                  type="email"
                  value={staffForm.email}
                  onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
                />
                <Input
                  placeholder="Password *"
                  type="password"
                  value={staffForm.password}
                  onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })}
                />
                <select
                  className="h-9 px-3 rounded-md border bg-background text-sm"
                  value={staffForm.role}
                  onChange={(e) =>
                    setStaffForm({ ...staffForm, role: e.target.value as 'staff' | 'receptionist' })
                  }
                >
                  <option value="staff">Staff (Managerial)</option>
                  <option value="receptionist">Receptionist</option>
                </select>
                <Button
                  type="button"
                  disabled={
                    !staffForm.name.trim() ||
                    !staffForm.email.trim() ||
                    !staffForm.password.trim() ||
                    createStaffMutation.isPending
                  }
                  onClick={() =>
                    createStaffMutation.mutate({
                      name: staffForm.name.trim(),
                      email: staffForm.email.trim(),
                      password: staffForm.password,
                      role: staffForm.role,
                    })
                  }
                >
                  <Plus className="h-4 w-4 mr-1.5" /> Add Staff
                </Button>
              </div>

              {staffMembers.length === 0 ? (
                <p className="text-xs text-muted-foreground">No staff or receptionist accounts added yet.</p>
              ) : (
                <div className="space-y-2">
                  {staffMembers.map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between gap-3 p-3 rounded-lg border bg-card"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold">{s.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {s.email} • <span className="capitalize">{s.role}</span> (No Prescriptions / No Doctor Chat)
                        </p>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-destructive"
                        title="Remove staff member"
                        onClick={() => deleteStaffMutation.mutate(s.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="rounded-[12px]">
            <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle>Weekly OPD Schedule</CardTitle>
                <CardDescription>Configure active days, start/end hours, and slot duration.</CardDescription>
              </div>
              {doctors.length > 0 && (
                <select
                  value={selectedDoctorId}
                  onChange={(e) => setSelectedDoctorId(e.target.value)}
                  className="h-9 rounded-[6px] border border-input bg-secondary px-3 text-sm"
                >
                  {doctors.map((d) => (
                    <option key={d.id} value={d.id}>
                      Dr. {d.name}
                    </option>
                  ))}
                </select>
              )}
            </CardHeader>
            <CardContent className="space-y-3">
              {schedule.map((day, idx) => (
                <div
                  key={day.day_of_week}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center p-3 rounded-[10px] border bg-muted/20"
                >
                  <label className="sm:col-span-3 flex items-center gap-2.5 text-sm font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={day.is_active}
                      onChange={(e) => {
                        const copy = [...schedule]
                        copy[idx] = { ...day, is_active: e.target.checked }
                        setSchedule(copy)
                      }}
                      className="h-4 w-4 rounded accent-primary"
                    />
                    {DAY_NAMES[day.day_of_week]}
                  </label>
                  <div className="sm:col-span-3">
                    <Input
                      type="time"
                      disabled={!day.is_active}
                      value={day.start_time}
                      onChange={(e) => {
                        const copy = [...schedule]
                        copy[idx] = { ...day, start_time: e.target.value }
                        setSchedule(copy)
                      }}
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <Input
                      type="time"
                      disabled={!day.is_active}
                      value={day.end_time}
                      onChange={(e) => {
                        const copy = [...schedule]
                        copy[idx] = { ...day, end_time: e.target.value }
                        setSchedule(copy)
                      }}
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <select
                      disabled={!day.is_active}
                      value={day.slot_duration_minutes}
                      onChange={(e) => {
                        const copy = [...schedule]
                        copy[idx] = {
                          ...day,
                          slot_duration_minutes: parseInt(e.target.value, 10) || 20,
                        }
                        setSchedule(copy)
                      }}
                      className="flex h-10 w-full rounded-[6px] border border-input bg-secondary px-2.5 text-sm disabled:opacity-50"
                    >
                      <option value={10}>10 min slots</option>
                      <option value={15}>15 min slots</option>
                      <option value={20}>20 min slots</option>
                      <option value={30}>30 min slots</option>
                    </select>
                  </div>
                </div>
              ))}

              <div className="flex justify-end pt-2">
                <Button
                  disabled={!selectedDoctorId || saveScheduleMutation.isPending}
                  onClick={() => saveScheduleMutation.mutate(schedule)}
                  className="rounded-[10px]"
                >
                  <Save className="h-4 w-4 mr-2" />
                  {saveScheduleMutation.isPending ? 'Saving Schedule...' : 'Save Weekly Hours'}
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card className="rounded-[12px]">
            <CardHeader>
              <CardTitle>Clinic Holidays &amp; Doctor Leaves</CardTitle>
              <CardDescription>Block out dates when the clinic or doctor is unavailable.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                <div>
                  <label className="text-xs font-medium mb-1 block">Start Date</label>
                  <Input
                    type="date"
                    value={leaveForm.start_date}
                    onChange={(e) => setLeaveForm({ ...leaveForm, start_date: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-xs font-medium mb-1 block">End Date</label>
                  <Input
                    type="date"
                    value={leaveForm.end_date}
                    onChange={(e) => setLeaveForm({ ...leaveForm, end_date: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-xs font-medium mb-1 block">Reason</label>
                  <Input
                    value={leaveForm.reason}
                    onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })}
                    placeholder="e.g. Public Holiday"
                  />
                </div>
                <Button
                  type="button"
                  disabled={
                    !selectedDoctorId ||
                    !leaveForm.start_date ||
                    !leaveForm.end_date ||
                    addLeaveMutation.isPending
                  }
                  onClick={() => addLeaveMutation.mutate(leaveForm)}
                  className="rounded-[10px]"
                >
                  <Plus className="h-4 w-4 mr-1.5" />
                  Add Leave
                </Button>
              </div>

              {leaves.length === 0 ? (
                <p className="text-xs text-muted-foreground">No upcoming leave dates scheduled.</p>
              ) : (
                <div className="divide-y rounded-[10px] border">
                  {leaves.map((lv) => (
                    <div key={lv.id} className="p-3 flex items-center justify-between text-sm">
                      <div>
                        <span className="font-medium">
                          {lv.start_date} → {lv.end_date}
                        </span>
                        {lv.reason && (
                          <span className="text-xs text-muted-foreground ml-2">· {lv.reason}</span>
                        )}
                      </div>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 text-destructive"
                        onClick={() => deleteLeaveMutation.mutate(lv.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 4: Sent Emails Audit Log */}
        <TabsContent value="sent-emails">
          <Card className="rounded-[12px]">
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Sent Emails Log</CardTitle>
                <CardDescription>
                  Complete history of appointment approvals, portal credentials, and test emails dispatched by your clinic.
                </CardDescription>
              </div>
              <Button variant="outline" size="sm" onClick={() => refetchEmails()}>
                Refresh
              </Button>
            </CardHeader>
            <CardContent>
              {emailLogs.length === 0 ? (
                <p className="text-sm text-muted-foreground py-8 text-center">
                  No emails have been sent yet.
                </p>
              ) : (
                <div className="divide-y rounded-[10px] border overflow-hidden">
                  {emailLogs.map((log) => (
                    <div key={log.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Badge variant={log.status === 'sent' ? 'success' : 'destructive'} className="text-[10px] uppercase">
                            {log.status}
                          </Badge>
                          <span className="font-semibold text-foreground">{log.recipient_email}</span>
                          {log.patient_id && (
                            <span className="font-mono text-muted-foreground">({log.patient_id})</span>
                          )}
                        </div>
                        <p className="text-muted-foreground truncate">{log.subject}</p>
                        {log.error_message && (
                          <p className="text-destructive text-[11px]">{log.error_message}</p>
                        )}
                      </div>
                      <div className="text-[11px] text-muted-foreground font-mono shrink-0">
                        {log.created_at}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 5: Security & Password */}
        <TabsContent value="security">
          <Card className="rounded-[12px] max-w-lg">
            <CardHeader>
              <CardTitle>Change Workstation Password</CardTitle>
              <CardDescription>
                Update the login password for your staff/doctor account.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handlePasswordSubmit} className="space-y-4">
                <div>
                  <label className="text-xs font-medium mb-1 block">Current Password *</label>
                  <Input
                    type="password"
                    value={pwdForm.current_password}
                    onChange={(e) => setPwdForm({ ...pwdForm, current_password: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="text-xs font-medium mb-1 block">
                    New Password * <span className="text-muted-foreground">(min 8 characters)</span>
                  </label>
                  <Input
                    type="password"
                    minLength={8}
                    value={pwdForm.new_password}
                    onChange={(e) => setPwdForm({ ...pwdForm, new_password: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="text-xs font-medium mb-1 block">Confirm New Password *</label>
                  <Input
                    type="password"
                    minLength={8}
                    value={pwdForm.confirm_password}
                    onChange={(e) => setPwdForm({ ...pwdForm, confirm_password: e.target.value })}
                    required
                  />
                </div>
                <Button type="submit" disabled={changePwdMutation.isPending} className="rounded-[10px]">
                  {changePwdMutation.isPending ? 'Updating...' : 'Update Password'}
                </Button>
              </form>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}
