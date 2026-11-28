import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  Search,
  UserPlus,
  Copy,
  Check,
  Phone,
  Mail,
  MapPin,
  Briefcase,
  HeartPulse,
  Calendar,
  Receipt,
  ShieldAlert,
  FileText,
  X,
  Edit3,
  Users,
} from 'lucide-react'
import { apiClient } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

export interface PatientRecord {
  id: string
  name: string
  phone: string
  email?: string | null
  age?: number | null
  date_of_birth?: string | null
  gender?: string | null
  blood_group?: string | null
  occupation?: string | null
  address?: string | null
  allergies?: string | null
  chronic_conditions?: string | null
  emergency_contact_name?: string | null
  emergency_contact_phone?: string | null
  emergency_contact_relation?: string | null
  notes?: string | null
  created_at?: string
}

interface PatientsListResponse {
  patients: PatientRecord[]
  limit: number
  offset: number
  count: number
}

interface PatientFormState {
  name: string
  phone: string
  email: string
  age: string
  date_of_birth: string
  gender: string
  blood_group: string
  occupation: string
  address: string
  allergies: string
  chronic_conditions: string
  emergency_contact_name: string
  emergency_contact_phone: string
  notes: string
}

const emptyForm: PatientFormState = {
  name: '',
  phone: '',
  email: '',
  age: '',
  date_of_birth: '',
  gender: '',
  blood_group: '',
  occupation: '',
  address: '',
  allergies: '',
  chronic_conditions: '',
  emergency_contact_name: '',
  emergency_contact_phone: '',
  notes: '',
}

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']

export const Patients: React.FC = () => {
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [newlyCreated, setNewlyCreated] = useState<{ id: string; name: string } | null>(null)

  const [showRegisterModal, setShowRegisterModal] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [form, setForm] = useState<PatientFormState>(emptyForm)

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['patients', search],
    queryFn: () =>
      apiClient<PatientsListResponse>(
        `/api/clinic/patients${search.trim() ? `?search=${encodeURIComponent(search.trim())}` : ''}`
      ),
  })

  const patients = data?.patients ?? []

  const { data: selectedPatient, isLoading: isLoadingDetail } = useQuery({
    queryKey: ['patient', selectedId],
    queryFn: () => apiClient<PatientRecord>(`/api/clinic/patients/${encodeURIComponent(selectedId!)}`),
    enabled: Boolean(selectedId),
  })

  const activePatient =
    selectedPatient || patients.find((p) => p.id === selectedId) || null

  const createMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiClient<{ id: string; name: string; phone: string }>('/api/clinic/patients', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['patients'] })
      setShowRegisterModal(false)
      setForm(emptyForm)
      setNewlyCreated({ id: created.id, name: created.name })
      setSelectedId(created.id)
      toast.success(`Registered ${created.name} with ID ${created.id}`)
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Failed to register patient')
    },
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      apiClient<PatientRecord>(`/api/clinic/patients/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: (_res, vars) => {
      queryClient.invalidateQueries({ queryKey: ['patients'] })
      queryClient.invalidateQueries({ queryKey: ['patient', vars.id] })
      setIsEditing(false)
      toast.success('Patient record updated')
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Failed to update patient')
    },
  })

  const handleCopyId = async (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation()
    try {
      await navigator.clipboard.writeText(id)
      setCopiedId(id)
      toast.success(`Copied Patient ID: ${id}`)
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800)
    } catch {
      toast.error('Unable to copy Patient ID')
    }
  }

  const buildPayload = () => {
    const parsedAge = form.age.trim() ? parseInt(form.age.trim(), 10) : null
    return {
      name: form.name.trim(),
      phone: form.phone.trim(),
      email: form.email.trim() || undefined,
      age: parsedAge && !Number.isNaN(parsedAge) ? parsedAge : undefined,
      date_of_birth: form.date_of_birth.trim() || undefined,
      gender: form.gender || undefined,
      blood_group: form.blood_group || undefined,
      occupation: form.occupation.trim() || undefined,
      address: form.address.trim() || undefined,
      allergies: form.allergies.trim() || undefined,
      chronic_conditions: form.chronic_conditions.trim() || undefined,
      emergency_contact_name: form.emergency_contact_name.trim() || undefined,
      emergency_contact_phone: form.emergency_contact_phone.trim() || undefined,
      notes: form.notes.trim() || undefined,
    }
  }

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.name.trim() || !form.phone.trim()) {
      toast.error('Patient name and mobile number are required')
      return
    }
    createMutation.mutate(buildPayload())
  }

  const openEditForActive = () => {
    if (!activePatient) return
    setForm({
      name: activePatient.name || '',
      phone: activePatient.phone || '',
      email: activePatient.email || '',
      age: activePatient.age != null ? String(activePatient.age) : '',
      date_of_birth: activePatient.date_of_birth || '',
      gender: activePatient.gender || '',
      blood_group: activePatient.blood_group || '',
      occupation: activePatient.occupation || '',
      address: activePatient.address || '',
      allergies: activePatient.allergies || '',
      chronic_conditions: activePatient.chronic_conditions || '',
      emergency_contact_name: activePatient.emergency_contact_name || '',
      emergency_contact_phone: activePatient.emergency_contact_phone || '',
      notes: activePatient.notes || '',
    })
    setIsEditing(true)
  }

  const handleUpdateSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!activePatient) return
    if (!form.name.trim() || !form.phone.trim()) {
      toast.error('Name and phone are required')
      return
    }
    updateMutation.mutate({ id: activePatient.id, payload: buildPayload() })
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Patients Directory</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Every registered patient receives a unique clinic ID (e.g. AHC-101) used for appointments, billing, and portal access.
          </p>
        </div>
        <Button
          onClick={() => {
            setForm(emptyForm)
            setShowRegisterModal(true)
          }}
          className="rounded-[12px] shrink-0"
        >
          <UserPlus className="h-4 w-4 mr-2" />
          Register New Patient
        </Button>
      </div>

      {/* Confirmation Banner after Registration */}
      {newlyCreated && (
        <div className="rounded-[12px] border border-emerald-500/30 bg-emerald-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Badge variant="success" className="font-mono text-sm px-3 py-1">
              {newlyCreated.id}
            </Badge>
            <div className="text-sm">
              <span className="font-semibold">{newlyCreated.name}</span> has been registered. Share ID{' '}
              <span className="font-mono font-bold">{newlyCreated.id}</span> for instant appointment scheduling & billing.
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => handleCopyId(newlyCreated.id)}
              className="rounded-[8px]"
            >
              {copiedId === newlyCreated.id ? <Check className="h-3.5 w-3.5 mr-1.5" /> : <Copy className="h-3.5 w-3.5 mr-1.5" />}
              Copy ID
            </Button>
            <Button
              size="sm"
              onClick={() => navigate(`/appointments?patient_id=${encodeURIComponent(newlyCreated.id)}`)}
              className="rounded-[8px]"
            >
              Book Appointment
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="h-8 w-8"
              onClick={() => setNewlyCreated(null)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Search Bar */}
      <div className="flex items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by Patient ID (e.g. PFH-101), name, or mobile..."
            className="pl-9"
          />
        </div>
        <Badge variant="secondary" className="h-9 px-3 rounded-[8px]">
          <Users className="h-3.5 w-3.5 mr-1.5" />
          {patients.length} {patients.length === 1 ? 'Patient' : 'Patients'}
        </Badge>
      </div>

      {/* Main Split Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Patient List */}
        <Card className="lg:col-span-7 rounded-[12px] overflow-hidden">
          <CardHeader className="pb-3 border-b">
            <CardTitle className="text-base">Registered Patients</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {isLoading ? (
              <div className="p-4 space-y-3">
                {[1, 2, 3, 4].map((n) => (
                  <Skeleton key={n} className="h-16 w-full rounded-lg" />
                ))}
              </div>
            ) : isError ? (
              <div className="p-8 text-center space-y-3">
                <p className="text-sm text-destructive">Failed to load patients.</p>
                <Button size="sm" variant="outline" onClick={() => refetch()}>
                  Retry
                </Button>
              </div>
            ) : patients.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <Users className="h-10 w-10 mx-auto text-muted-foreground/50" />
                <div>
                  <p className="font-medium text-sm">
                    {search.trim() ? 'No matching patients found' : 'No patients registered yet'}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {search.trim()
                      ? 'Try searching with a different Patient ID, name, or phone number.'
                      : 'Register your first patient to generate their unique Patient ID.'}
                  </p>
                </div>
                {!search.trim() && (
                  <Button
                    size="sm"
                    onClick={() => {
                      setForm(emptyForm)
                      setShowRegisterModal(true)
                    }}
                  >
                    <UserPlus className="h-4 w-4 mr-1.5" />
                    Register First Patient
                  </Button>
                )}
              </div>
            ) : (
              <div className="divide-y max-h-[600px] overflow-y-auto">
                {patients.map((p) => {
                  const isSelected = activePatient?.id === p.id
                  return (
                    <div
                      key={p.id}
                      onClick={() => {
                        setSelectedId(p.id)
                        setIsEditing(false)
                      }}
                      className={`p-4 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-primary/8 border-l-4 border-l-primary'
                          : 'hover:bg-muted/40'
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={(e) => handleCopyId(p.id, e)}
                            title="Copy Patient ID"
                            className="inline-flex items-center gap-1 font-mono text-xs font-bold px-2 py-0.5 rounded bg-primary/15 text-primary hover:bg-primary/25 transition-colors cursor-pointer"
                          >
                            {p.id}
                            {copiedId === p.id ? (
                              <Check className="h-3 w-3" />
                            ) : (
                              <Copy className="h-3 w-3 opacity-70" />
                            )}
                          </button>
                          <span className="font-semibold text-sm truncate">{p.name}</span>
                          {p.blood_group && p.blood_group !== 'unknown' && (
                            <Badge variant="outline" className="text-[11px] px-1.5 py-0">
                              {p.blood_group}
                            </Badge>
                          )}
                        </div>
                        <div className="flex items-center gap-3 text-xs text-muted-foreground flex-wrap">
                          <span className="inline-flex items-center gap-1">
                            <Phone className="h-3 w-3" />
                            {p.phone}
                          </span>
                          {p.age != null && <span>{p.age} yrs</span>}
                          {p.gender && p.gender !== 'unspecified' && (
                            <span className="capitalize">{p.gender}</span>
                          )}
                          {p.occupation && (
                            <span className="inline-flex items-center gap-1 truncate max-w-[160px]">
                              <Briefcase className="h-3 w-3" />
                              {p.occupation}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 px-2 text-xs"
                          onClick={(e) => {
                            e.stopPropagation()
                            navigate(`/appointments?patient_id=${encodeURIComponent(p.id)}`)
                          }}
                        >
                          Book
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 px-2 text-xs"
                          onClick={(e) => {
                            e.stopPropagation()
                            navigate(`/billing?patient_id=${encodeURIComponent(p.id)}`)
                          }}
                        >
                          Bill
                        </Button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Medical Card / Patient Detail Panel */}
        <Card className="lg:col-span-5 rounded-[12px]">
          <CardHeader className="pb-3 border-b flex flex-row items-center justify-between space-y-0">
            <CardTitle className="text-base">Patient Medical Card</CardTitle>
            {activePatient && !isEditing && (
              <Button size="sm" variant="outline" onClick={openEditForActive} className="h-8 rounded-[8px]">
                <Edit3 className="h-3.5 w-3.5 mr-1.5" />
                Edit Details
              </Button>
            )}
          </CardHeader>
          <CardContent className="pt-5">
            {isLoadingDetail && selectedId && !activePatient ? (
              <div className="space-y-3">
                <Skeleton className="h-8 w-44" />
                <Skeleton className="h-24 w-full" />
              </div>
            ) : !activePatient ? (
              <div className="py-14 text-center text-sm text-muted-foreground space-y-2">
                <FileText className="h-9 w-9 mx-auto opacity-40" />
                <p>Select a patient from the list to view their Patient ID, demographics, and clinical card.</p>
              </div>
            ) : isEditing ? (
              <form onSubmit={handleUpdateSubmit} className="space-y-3">
                <div className="flex items-center justify-between mb-2">
                  <Badge className="font-mono">{activePatient.id}</Badge>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setIsEditing(false)}>
                    Cancel
                  </Button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium mb-1 block">Full Name *</label>
                    <Input
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      required
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium mb-1 block">Mobile Phone *</label>
                    <Input
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      required
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium mb-1 block">Email</label>
                    <Input
                      type="email"
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium mb-1 block">Age</label>
                    <Input
                      type="number"
                      min={0}
                      max={130}
                      value={form.age}
                      onChange={(e) => setForm({ ...form, age: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium mb-1 block">Gender</label>
                    <select
                      value={form.gender}
                      onChange={(e) => setForm({ ...form, gender: e.target.value })}
                      className="flex h-10 w-full rounded-[6px] border border-input bg-secondary px-3 text-sm"
                    >
                      <option value="">Unspecified</option>
                      <option value="male">Male</option>
                      <option value="female">Female</option>
                      <option value="other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-medium mb-1 block">Blood Group</label>
                    <select
                      value={form.blood_group}
                      onChange={(e) => setForm({ ...form, blood_group: e.target.value })}
                      className="flex h-10 w-full rounded-[6px] border border-input bg-secondary px-3 text-sm"
                    >
                      <option value="">Unknown</option>
                      {BLOOD_GROUPS.map((bg) => (
                        <option key={bg} value={bg}>
                          {bg}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-medium mb-1 block">Date of Birth</label>
                    <Input
                      type="date"
                      value={form.date_of_birth}
                      onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium mb-1 block">Occupation</label>
                    <Input
                      value={form.occupation}
                      onChange={(e) => setForm({ ...form, occupation: e.target.value })}
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs font-medium mb-1 block">Residential Address</label>
                  <Input
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium mb-1 block">Emergency Contact Name</label>
                    <Input
                      value={form.emergency_contact_name}
                      onChange={(e) => setForm({ ...form, emergency_contact_name: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium mb-1 block">Emergency Contact Phone</label>
                    <Input
                      value={form.emergency_contact_phone}
                      onChange={(e) => setForm({ ...form, emergency_contact_phone: e.target.value })}
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs font-medium mb-1 block">Known Allergies</label>
                  <Input
                    value={form.allergies}
                    onChange={(e) => setForm({ ...form, allergies: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-xs font-medium mb-1 block">Chronic Conditions</label>
                  <Input
                    value={form.chronic_conditions}
                    onChange={(e) => setForm({ ...form, chronic_conditions: e.target.value })}
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setIsEditing(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={updateMutation.isPending}>
                    {updateMutation.isPending ? 'Saving...' : 'Save Changes'}
                  </Button>
                </div>
              </form>
            ) : (
              <div className="space-y-5">
                {/* Identity Header */}
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge className="font-mono text-sm px-2.5 py-0.5">{activePatient.id}</Badge>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7"
                        onClick={() => handleCopyId(activePatient.id)}
                        title="Copy Patient ID"
                      >
                        {copiedId === activePatient.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </Button>
                    </div>
                    <h2 className="text-xl font-bold mt-2">{activePatient.name}</h2>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {[
                        activePatient.age != null ? `${activePatient.age} yrs` : null,
                        activePatient.gender && activePatient.gender !== 'unspecified'
                          ? activePatient.gender
                          : null,
                        activePatient.blood_group && activePatient.blood_group !== 'unknown'
                          ? `Blood ${activePatient.blood_group}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'Demographics incomplete'}
                    </p>
                  </div>
                </div>

                {/* Quick Action Bar */}
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    className="rounded-[10px]"
                    onClick={() =>
                      navigate(`/appointments?patient_id=${encodeURIComponent(activePatient.id)}`)
                    }
                  >
                    <Calendar className="h-3.5 w-3.5 mr-1.5" />
                    Schedule Appointment
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="rounded-[10px]"
                    onClick={() =>
                      navigate(`/billing?patient_id=${encodeURIComponent(activePatient.id)}`)
                    }
                  >
                    <Receipt className="h-3.5 w-3.5 mr-1.5" />
                    Generate Bill
                  </Button>
                </div>

                {/* Contact & Social Profile */}
                <div className="rounded-[10px] border bg-muted/30 p-3.5 space-y-2.5 text-sm">
                  <div className="flex items-center gap-2">
                    <Phone className="h-4 w-4 text-muted-foreground shrink-0" />
                    <span>{activePatient.phone}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Mail className="h-4 w-4 text-muted-foreground shrink-0" />
                    <span className={activePatient.email ? '' : 'text-muted-foreground italic'}>
                      {activePatient.email || 'No email on file'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Briefcase className="h-4 w-4 text-muted-foreground shrink-0" />
                    <span className={activePatient.occupation ? '' : 'text-muted-foreground italic'}>
                      {activePatient.occupation || 'Occupation not specified'}
                    </span>
                  </div>
                  <div className="flex items-start gap-2">
                    <MapPin className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
                    <span className={activePatient.address ? '' : 'text-muted-foreground italic'}>
                      {activePatient.address || 'Address not specified'}
                    </span>
                  </div>
                  {activePatient.date_of_birth && (
                    <div className="flex items-center gap-2">
                      <Calendar className="h-4 w-4 text-muted-foreground shrink-0" />
                      <span>DOB: {activePatient.date_of_birth}</span>
                    </div>
                  )}
                </div>

                {/* Medical Flags */}
                <div className="space-y-2.5">
                  <div className="rounded-[10px] border p-3 bg-amber-500/5 border-amber-500/20">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
                      <ShieldAlert className="h-3.5 w-3.5" />
                      Allergies
                    </div>
                    <p className="text-sm mt-1">
                      {activePatient.allergies || 'No known allergies recorded'}
                    </p>
                  </div>

                  <div className="rounded-[10px] border p-3">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                      <HeartPulse className="h-3.5 w-3.5" />
                      Chronic Conditions
                    </div>
                    <p className="text-sm mt-1">
                      {activePatient.chronic_conditions || 'None reported'}
                    </p>
                  </div>

                  {(activePatient.emergency_contact_name || activePatient.emergency_contact_phone) && (
                    <div className="rounded-[10px] border p-3">
                      <div className="text-xs font-semibold text-muted-foreground">Emergency Contact</div>
                      <p className="text-sm mt-1">
                        {activePatient.emergency_contact_name || 'Contact'}
                        {activePatient.emergency_contact_phone
                          ? ` — ${activePatient.emergency_contact_phone}`
                          : ''}
                      </p>
                    </div>
                  )}

                  {activePatient.notes && (
                    <div className="rounded-[10px] border p-3">
                      <div className="text-xs font-semibold text-muted-foreground">Clinical Notes</div>
                      <p className="text-sm mt-1 whitespace-pre-wrap">{activePatient.notes}</p>
                    </div>
                  )}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Register Patient Modal */}
      {showRegisterModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card border rounded-[12px] shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold">Register New Patient</h2>
                <p className="text-xs text-muted-foreground">
                  A unique 6-character Patient ID (e.g. PFH-101) will be automatically assigned.
                </p>
              </div>
              <Button
                size="icon"
                variant="ghost"
                onClick={() => setShowRegisterModal(false)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="text-xs font-medium mb-1 block">Full Name *</label>
                  <Input
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g. Rohan Sharma"
                    required
                  />
                </div>
                <div>
                  <label className="text-xs font-medium mb-1 block">Mobile Phone *</label>
                  <Input
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="+91 98765 43210"
                    required
                  />
                </div>
                <div>
                  <label className="text-xs font-medium mb-1 block">Email Address</label>
                  <Input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="patient@example.com"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-xs font-medium mb-1 block">Age</label>
                    <Input
                      type="number"
                      min={0}
                      max={130}
                      value={form.age}
                      onChange={(e) => setForm({ ...form, age: e.target.value })}
                      placeholder="32"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium mb-1 block">Gender</label>
                    <select
                      value={form.gender}
                      onChange={(e) => setForm({ ...form, gender: e.target.value })}
                      className="flex h-10 w-full rounded-[6px] border border-input bg-secondary px-2.5 text-sm"
                    >
                      <option value="">Select</option>
                      <option value="male">Male</option>
                      <option value="female">Female</option>
                      <option value="other">Other</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="text-xs font-medium mb-1 block">Date of Birth</label>
                  <Input
                    type="date"
                    value={form.date_of_birth}
                    onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-xs font-medium mb-1 block">Blood Group</label>
                  <select
                    value={form.blood_group}
                    onChange={(e) => setForm({ ...form, blood_group: e.target.value })}
                    className="flex h-10 w-full rounded-[6px] border border-input bg-secondary px-3 text-sm"
                  >
                    <option value="">Unknown / Select</option>
                    {BLOOD_GROUPS.map((bg) => (
                      <option key={bg} value={bg}>
                        {bg}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium mb-1 block">Occupation</label>
                  <Input
                    value={form.occupation}
                    onChange={(e) => setForm({ ...form, occupation: e.target.value })}
                    placeholder="e.g. Software Engineer, Teacher"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium mb-1 block">Emergency Contact Name</label>
                  <Input
                    value={form.emergency_contact_name}
                    onChange={(e) => setForm({ ...form, emergency_contact_name: e.target.value })}
                    placeholder="Next of kin name"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="text-xs font-medium mb-1 block">Residential Address</label>
                  <Input
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    placeholder="Flat / Street, City, PIN"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium mb-1 block">Emergency Contact Phone</label>
                  <Input
                    value={form.emergency_contact_phone}
                    onChange={(e) => setForm({ ...form, emergency_contact_phone: e.target.value })}
                    placeholder="+91 98..."
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="text-xs font-medium mb-1 block">Known Allergies</label>
                  <Input
                    value={form.allergies}
                    onChange={(e) => setForm({ ...form, allergies: e.target.value })}
                    placeholder="e.g. Penicillin, Peanuts"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium mb-1 block">Chronic Conditions</label>
                  <Input
                    value={form.chronic_conditions}
                    onChange={(e) => setForm({ ...form, chronic_conditions: e.target.value })}
                    placeholder="e.g. Hypertension, Type 2 Diabetes"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-medium mb-1 block">Additional Clinical Notes</label>
                <Input
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Optional baseline notes"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2 border-t">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowRegisterModal(false)}
                  className="rounded-[10px]"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="rounded-[10px]"
                >
                  {createMutation.isPending ? 'Generating Patient ID...' : 'Register Patient & Generate ID'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
