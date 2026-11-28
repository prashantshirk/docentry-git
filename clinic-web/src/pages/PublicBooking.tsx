import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  Calendar,
  Clock,
  MapPin,
  Phone,
  CheckCircle2,
  Copy,
  Check,
  Search,
  UserCheck,
  UserPlus,
  ArrowRight,
  Stethoscope,
  ShieldCheck,
} from 'lucide-react'
import { apiClient } from '@/lib/api'
import { clinicConfig, loadClinicBranding } from '@/config/clinic'
import { ClinicBrandLogo } from '@/components/ClinicBrandLogo'
import { ThemeToggle } from '@/components/ThemeToggle'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'

interface VerifiedPatient {
  id: string
  name: string
  phone: string
  email?: string
  age?: number
  gender?: string
  blood_group?: string
  occupation?: string
  address?: string
}

interface BookingResponse {
  appointment_id: string
  patient_id: string
  patient_name: string
  doctor_name: string
  starts_at: string
  ends_at: string
  status: string
  message: string
}

const TIME_SLOTS = [
  '09:30',
  '10:00',
  '10:30',
  '11:00',
  '11:30',
  '12:00',
  '14:00',
  '15:00',
  '16:00',
  '17:00',
  '18:00',
]

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']

export const PublicBooking: React.FC = () => {
  const todayStr = new Date().toLocaleDateString('en-CA')

  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [selectedDate, setSelectedDate] = useState(todayStr)
  const [selectedTime, setSelectedTime] = useState('10:00')
  const [notes, setNotes] = useState('')

  const [mode, setMode] = useState<'existing' | 'new'>('existing')

  // Existing Patient ID lookup
  const [patientIdInput, setPatientIdInput] = useState('')
  const [verifiedPatient, setVerifiedPatient] = useState<VerifiedPatient | null>(null)
  const [lookupError, setLookupError] = useState('')
  const [isLookingUp, setIsLookingUp] = useState(false)

  // New Patient Registration fields
  const [newForm, setNewForm] = useState({
    patient_name: '',
    patient_phone: '',
    patient_email: '',
    age: '',
    date_of_birth: '',
    gender: '',
    blood_group: '',
    occupation: '',
    address: '',
    emergency_contact_name: '',
    emergency_contact_phone: '',
    allergies: '',
    chronic_conditions: '',
  })

  // Confirmation result
  const [bookingResult, setBookingResult] = useState<BookingResponse | null>(null)
  const [copiedId, setCopiedId] = useState(false)

  const clinicSlugOrId = clinicConfig.clinicId
  const [selectedDoctorId, setSelectedDoctorId] = useState('')

  useEffect(() => {
    loadClinicBranding()
  }, [])

  interface PublicDoctor {
    id: string
    name: string
    specialization: string
    consultation_fee_cents: number
  }
  interface PublicSlot {
    starts_at: string
    ends_at: string
    label: string
    available: boolean
  }

  const { data: publicDoctors = [] } = useQuery({
    queryKey: ['public-doctors', clinicSlugOrId],
    queryFn: () =>
      apiClient<PublicDoctor[]>(`/api/public/clinic/${encodeURIComponent(clinicSlugOrId)}/doctors`, {
        skipAuth: true,
      }),
  })

  useEffect(() => {
    if (!selectedDoctorId && publicDoctors.length > 0) {
      setSelectedDoctorId(publicDoctors[0].id)
    }
  }, [publicDoctors, selectedDoctorId])

  const { data: publicSlots = [] } = useQuery({
    queryKey: ['public-slots', clinicSlugOrId, selectedDoctorId, selectedDate],
    enabled: Boolean(selectedDate),
    queryFn: () => {
      const qs = new URLSearchParams({ date: selectedDate })
      if (selectedDoctorId) qs.set('doctor_id', selectedDoctorId)
      return apiClient<PublicSlot[]>(
        `/api/public/clinic/${encodeURIComponent(clinicSlugOrId)}/slots?${qs.toString()}`,
        { skipAuth: true }
      )
    },
  })

  const handleVerifyPatientId = async () => {
    const clean = patientIdInput.trim().toUpperCase()
    if (!clean) {
      setLookupError('Please enter your Patient ID (e.g. PFH-101)')
      return
    }
    setIsLookingUp(true)
    setLookupError('')
    try {
      const res = await apiClient<VerifiedPatient>(
        `/api/public/clinic/${encodeURIComponent(clinicSlugOrId)}/patient/${encodeURIComponent(clean)}`,
        { skipAuth: true }
      )
      setVerifiedPatient(res)
      setPatientIdInput(res.id)
    } catch {
      setVerifiedPatient(null)
      setLookupError(
        `No patient record found for ID "${clean}". Check your ID or switch to New Patient Registration.`
      )
    } finally {
      setIsLookingUp(false)
    }
  }

  const bookMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiClient<BookingResponse>(
        `/api/public/clinic/${encodeURIComponent(clinicSlugOrId)}/book`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
          skipAuth: true,
        }
      ),
    onSuccess: (res) => {
      setBookingResult(res)
      setStep(3)
      toast.success('Appointment request submitted for approval!')
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Unable to submit booking request')
    },
  })

  const handleSubmitBooking = (e: React.FormEvent) => {
    e.preventDefault()

    const startDt = new Date(`${selectedDate}T${selectedTime}:00`)
    if (Number.isNaN(startDt.getTime())) {
      toast.error('Please pick a valid date and time')
      return
    }
    const endDt = new Date(startDt.getTime() + 20 * 60_000)

    if (mode === 'existing') {
      if (!verifiedPatient) {
        toast.error('Please verify your Patient ID first')
        return
      }
      bookMutation.mutate({
        doctor_id: selectedDoctorId || undefined,
        patient_id: verifiedPatient.id,
        starts_at: startDt.toISOString(),
        ends_at: endDt.toISOString(),
        notes: notes.trim() || undefined,
      })
      return
    }

    if (!newForm.patient_name.trim() || !newForm.patient_phone.trim() || !newForm.patient_email.trim()) {
      toast.error('Full name, mobile phone, and email address are required for new registration')
      return
    }

    const parsedAge = newForm.age.trim() ? parseInt(newForm.age.trim(), 10) : undefined
    bookMutation.mutate({
      doctor_id: selectedDoctorId || undefined,
      patient_name: newForm.patient_name.trim(),
      patient_phone: newForm.patient_phone.trim(),
      patient_email: newForm.patient_email.trim(),
      age: parsedAge && !Number.isNaN(parsedAge) ? parsedAge : undefined,
      date_of_birth: newForm.date_of_birth.trim() || undefined,
      gender: newForm.gender || undefined,
      blood_group: newForm.blood_group || undefined,
      occupation: newForm.occupation.trim() || undefined,
      address: newForm.address.trim() || undefined,
      emergency_contact_name: newForm.emergency_contact_name.trim() || undefined,
      emergency_contact_phone: newForm.emergency_contact_phone.trim() || undefined,
      allergies: newForm.allergies.trim() || undefined,
      chronic_conditions: newForm.chronic_conditions.trim() || undefined,
      starts_at: startDt.toISOString(),
      ends_at: endDt.toISOString(),
      notes: notes.trim() || undefined,
    })
  }

  const handleCopyAssignedId = async () => {
    if (!bookingResult) return
    try {
      await navigator.clipboard.writeText(bookingResult.patient_id)
      setCopiedId(true)
      toast.success(`Copied Patient ID: ${bookingResult.patient_id}`)
      setTimeout(() => setCopiedId(false), 1800)
    } catch {
      toast.error('Unable to copy Patient ID')
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground py-8 px-4">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Clinic Header Banner */}
        <Card className="rounded-[12px] border-primary/20">
          <CardContent className="pt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-3">
                <ClinicBrandLogo size="md" />
                <div>
                  <h1 className="text-xl font-bold tracking-tight">{clinicConfig.clinicName}</h1>
                  <p className="text-xs text-muted-foreground">
                    {clinicConfig.tagline || `${clinicConfig.doctorName} · ${clinicConfig.speciality}`}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-4 text-xs text-muted-foreground pt-2 flex-wrap">
                {clinicConfig.address && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" />
                    {clinicConfig.address}
                  </span>
                )}
                {clinicConfig.phone && (
                  <span className="inline-flex items-center gap-1">
                    <Phone className="h-3.5 w-3.5" />
                    {clinicConfig.phone}
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <ThemeToggle />
              <Link to="/portal/login">
                <Button variant="outline" size="sm" className="rounded-[10px]">
                  Patient Portal Login
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>

        {/* Step Indicator */}
        <div className="flex items-center justify-between px-2 text-xs font-medium">
          <div className={`flex items-center gap-2 ${step >= 1 ? 'text-primary font-semibold' : 'text-muted-foreground'}`}>
            <span className="h-6 w-6 rounded-full bg-primary/15 text-primary flex items-center justify-center">
              1
            </span>
            Select Slot
          </div>
          <div className="h-px flex-1 bg-border mx-3" />
          <div className={`flex items-center gap-2 ${step >= 2 ? 'text-primary font-semibold' : 'text-muted-foreground'}`}>
            <span className={`h-6 w-6 rounded-full flex items-center justify-center ${step >= 2 ? 'bg-primary/15 text-primary' : 'bg-muted text-muted-foreground'}`}>
              2
            </span>
            Patient Details
          </div>
          <div className="h-px flex-1 bg-border mx-3" />
          <div className={`flex items-center gap-2 ${step === 3 ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-muted-foreground'}`}>
            <span className={`h-6 w-6 rounded-full flex items-center justify-center ${step === 3 ? 'bg-emerald-500/15 text-emerald-600' : 'bg-muted text-muted-foreground'}`}>
              3
            </span>
            Request Submitted
          </div>
        </div>

        {/* Step 1: Date & Slot Selection */}
        {step === 1 && (
          <Card className="rounded-[12px]">
            <CardHeader>
              <CardTitle>Choose Appointment Date &amp; Time</CardTitle>
              <CardDescription>
                Select your preferred consultation slot. Appointments are confirmed upon doctor review.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              {publicDoctors.length > 0 && (
                <div>
                  <label className="text-xs font-medium mb-1.5 block">Select Doctor *</label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {publicDoctors.map((doc) => (
                      <button
                        key={doc.id}
                        type="button"
                        onClick={() => setSelectedDoctorId(doc.id)}
                        className={`text-left p-3 rounded-[10px] border transition-colors cursor-pointer ${selectedDoctorId === doc.id
                            ? 'border-primary bg-primary/10'
                            : 'border-border bg-background hover:bg-muted'
                          }`}
                      >
                        <div className="font-semibold text-sm">Dr. {doc.name}</div>
                        <div className="text-xs text-muted-foreground">
                          {doc.specialization || 'General Consultation'}
                          {doc.consultation_fee_cents > 0
                            ? ` · ₹${Math.round(doc.consultation_fee_cents / 100)}`
                            : ''}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="text-xs font-medium mb-1.5 block">Preferred Date *</label>
                <Input
                  type="date"
                  min={todayStr}
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="max-w-xs"
                />
              </div>

              <div>
                <label className="text-xs font-medium mb-2 block">Available Time Slots *</label>
                {publicSlots.length > 0 ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                    {publicSlots.map((slot) => {
                      const timeVal = slot.starts_at.slice(11, 16)
                      return (
                        <button
                          key={slot.starts_at}
                          type="button"
                          disabled={!slot.available}
                          onClick={() => setSelectedTime(timeVal)}
                          className={`h-10 px-2 rounded-[8px] border text-xs font-medium transition-colors ${!slot.available
                              ? 'opacity-40 cursor-not-allowed bg-muted line-through'
                              : selectedTime === timeVal
                                ? 'bg-primary text-primary-foreground border-primary cursor-pointer'
                                : 'bg-background hover:bg-muted cursor-pointer'
                            }`}
                        >
                          {slot.label}
                        </button>
                      )
                    })}
                  </div>
                ) : (
                  <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
                    {TIME_SLOTS.map((slot) => (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => setSelectedTime(slot)}
                        className={`h-10 rounded-[8px] border text-sm font-medium transition-colors cursor-pointer ${selectedTime === slot
                            ? 'bg-primary text-primary-foreground border-primary'
                            : 'bg-background hover:bg-muted'
                          }`}
                      >
                        {slot}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="text-xs font-medium mb-1.5 block">
                  Reason for Visit / Symptoms
                </label>
                <Input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Fever & cold for 2 days, Routine checkup"
                />
              </div>

              <div className="flex justify-end pt-2">
                <Button onClick={() => setStep(2)} className="rounded-[10px]">
                  Continue to Patient Details
                  <ArrowRight className="h-4 w-4 ml-2" />
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Step 2: Existing Patient vs New Patient Registration */}
        {step === 2 && (
          <Card className="rounded-[12px]">
            <CardHeader>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <CardTitle>Patient Identification</CardTitle>
                  <CardDescription>
                    Slot: {selectedDate} at {selectedTime}
                  </CardDescription>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setStep(1)}>
                  Change Slot
                </Button>
              </div>

              {/* Mode Switcher */}
              <div className="grid grid-cols-2 gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setMode('existing')}
                  className={`p-3 rounded-[10px] border text-left transition-colors cursor-pointer ${mode === 'existing'
                      ? 'border-primary bg-primary/10'
                      : 'bg-muted/30 hover:bg-muted/50'
                    }`}
                >
                  <div className="flex items-center gap-2 font-semibold text-sm">
                    <UserCheck className="h-4 w-4 text-primary" />
                    Existing Patient
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Book using your Patient ID (e.g. PFH-101)
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setMode('new')}
                  className={`p-3 rounded-[10px] border text-left transition-colors cursor-pointer ${mode === 'new'
                      ? 'border-primary bg-primary/10'
                      : 'bg-muted/30 hover:bg-muted/50'
                    }`}
                >
                  <div className="flex items-center gap-2 font-semibold text-sm">
                    <UserPlus className="h-4 w-4 text-primary" />
                    New Patient
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Register details &amp; get Patient ID
                  </p>
                </button>
              </div>
            </CardHeader>

            <CardContent>
              <form onSubmit={handleSubmitBooking} className="space-y-4">
                {mode === 'existing' ? (
                  <div className="space-y-4">
                    <div>
                      <label className="text-xs font-medium mb-1.5 block">
                        Enter Your Patient ID *
                      </label>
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
                          disabled={isLookingUp}
                          onClick={handleVerifyPatientId}
                          className="rounded-[8px] shrink-0"
                        >
                          <Search className="h-4 w-4 mr-1.5" />
                          {isLookingUp ? 'Verifying...' : 'Verify ID'}
                        </Button>
                      </div>
                      {lookupError && (
                        <p className="text-xs text-destructive mt-2">{lookupError}</p>
                      )}
                    </div>

                    {verifiedPatient && (
                      <div className="rounded-[10px] border border-emerald-500/30 bg-emerald-500/10 p-4 space-y-1.5">
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                          <span className="font-mono font-bold text-sm">{verifiedPatient.id}</span>
                          <span className="font-semibold text-sm">{verifiedPatient.name}</span>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {[
                            verifiedPatient.phone,
                            verifiedPatient.age ? `${verifiedPatient.age} yrs` : null,
                            verifiedPatient.blood_group && verifiedPatient.blood_group !== 'unknown'
                              ? `Blood ${verifiedPatient.blood_group}`
                              : null,
                            verifiedPatient.occupation,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs font-medium mb-1 block">Full Name *</label>
                        <Input
                          value={newForm.patient_name}
                          onChange={(e) => setNewForm({ ...newForm, patient_name: e.target.value })}
                          placeholder="Your full name"
                          required
                        />
                      </div>
                      <div>
                        <label className="text-xs font-medium mb-1 block">Mobile Phone *</label>
                        <Input
                          value={newForm.patient_phone}
                          onChange={(e) => setNewForm({ ...newForm, patient_phone: e.target.value })}
                          placeholder="+91 98765 43210"
                          required
                        />
                      </div>
                      <div>
                        <label className="text-xs font-medium mb-1 block">
                          Email Address * <span className="text-muted-foreground">(for portal password)</span>
                        </label>
                        <Input
                          type="email"
                          value={newForm.patient_email}
                          onChange={(e) => setNewForm({ ...newForm, patient_email: e.target.value })}
                          placeholder="you@example.com"
                          required
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="text-xs font-medium mb-1 block">Age</label>
                          <Input
                            type="number"
                            min={0}
                            max={130}
                            value={newForm.age}
                            onChange={(e) => setNewForm({ ...newForm, age: e.target.value })}
                            placeholder="28"
                          />
                        </div>
                        <div>
                          <label className="text-xs font-medium mb-1 block">Gender</label>
                          <select
                            value={newForm.gender}
                            onChange={(e) => setNewForm({ ...newForm, gender: e.target.value })}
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
                          value={newForm.date_of_birth}
                          onChange={(e) =>
                            setNewForm({ ...newForm, date_of_birth: e.target.value })
                          }
                        />
                      </div>
                      <div>
                        <label className="text-xs font-medium mb-1 block">Blood Group</label>
                        <select
                          value={newForm.blood_group}
                          onChange={(e) => setNewForm({ ...newForm, blood_group: e.target.value })}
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
                          value={newForm.occupation}
                          onChange={(e) => setNewForm({ ...newForm, occupation: e.target.value })}
                          placeholder="e.g. Engineer, Student"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-medium mb-1 block">Emergency Contact Name</label>
                        <Input
                          value={newForm.emergency_contact_name}
                          onChange={(e) =>
                            setNewForm({ ...newForm, emergency_contact_name: e.target.value })
                          }
                          placeholder="Spouse / Parent name"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs font-medium mb-1 block">Residential Address</label>
                        <Input
                          value={newForm.address}
                          onChange={(e) => setNewForm({ ...newForm, address: e.target.value })}
                          placeholder="House / Street, City"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-medium mb-1 block">Emergency Contact Phone</label>
                        <Input
                          value={newForm.emergency_contact_phone}
                          onChange={(e) =>
                            setNewForm({ ...newForm, emergency_contact_phone: e.target.value })
                          }
                          placeholder="+91 98..."
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs font-medium mb-1 block">Known Allergies</label>
                        <Input
                          value={newForm.allergies}
                          onChange={(e) => setNewForm({ ...newForm, allergies: e.target.value })}
                          placeholder="None or specify"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-medium mb-1 block">Chronic Conditions</label>
                        <Input
                          value={newForm.chronic_conditions}
                          onChange={(e) =>
                            setNewForm({ ...newForm, chronic_conditions: e.target.value })
                          }
                          placeholder="e.g. Diabetes, Asthma"
                        />
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between pt-3 border-t">
                  <Button type="button" variant="outline" onClick={() => setStep(1)} className="rounded-[10px]">
                    Back
                  </Button>
                  <Button
                    type="submit"
                    disabled={bookMutation.isPending || (mode === 'existing' && !verifiedPatient)}
                    className="rounded-[10px]"
                  >
                    {bookMutation.isPending ? 'Submitting Request...' : 'Request Appointment'}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        )}

        {/* Step 3: Pending Approval Confirmation */}
        {step === 3 && bookingResult && (
          <Card className="rounded-[12px] border-amber-500/30">
            <CardContent className="pt-8 pb-8 text-center space-y-5 max-w-lg mx-auto">
              <div className="h-14 w-14 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
                <Clock className="h-7 w-7" />
              </div>

              <div className="space-y-2">
                <Badge variant="warning" className="px-3 py-1">
                  Awaiting Doctor Approval
                </Badge>
                <h2 className="text-xl font-bold">Appointment Request Submitted</h2>
                <p className="text-sm text-muted-foreground">
                  {bookingResult.message}
                </p>
              </div>

              <div className="rounded-[12px] border bg-muted/40 p-4 space-y-3 text-left">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">Your Unique Patient ID</span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-base text-primary">
                      {bookingResult.patient_id}
                    </span>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7"
                      onClick={handleCopyAssignedId}
                      title="Copy Patient ID"
                    >
                      {copiedId ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                    </Button>
                  </div>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Patient Name</span>
                  <span className="font-semibold">{bookingResult.patient_name}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Doctor</span>
                  <span className="font-semibold">Dr. {bookingResult.doctor_name}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">Requested Slot</span>
                  <span className="font-semibold">
                    {new Date(bookingResult.starts_at).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              </div>

              <div className="rounded-[10px] border bg-sky-500/5 border-sky-500/20 p-3.5 text-xs text-left flex gap-2.5">
                <ShieldCheck className="h-4 w-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
                <div>
                  Save your Patient ID (<strong className="font-mono">{bookingResult.patient_id}</strong>).
                  Once approved by the doctor, you will receive an email with confirmation and your{' '}
                  <strong>Patient Portal password</strong> to sign in at{' '}
                  <Link to="/portal/login" className="text-primary underline font-medium">
                    Patient Portal
                  </Link>
                  .
                </div>
              </div>

              <div className="flex justify-center gap-3 pt-2">
                <Button
                  variant="outline"
                  onClick={() => {
                    setBookingResult(null)
                    setStep(1)
                    setNotes('')
                  }}
                  className="rounded-[10px]"
                >
                  Book Another Visit
                </Button>
                <Link to="/portal/login">
                  <Button className="rounded-[10px]">Go to Patient Portal</Button>
                </Link>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  )
}
