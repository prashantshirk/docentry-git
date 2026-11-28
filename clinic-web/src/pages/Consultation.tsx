import React, { useState, useEffect } from 'react'
import { useSearchParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  Stethoscope,
  Search,
  UserCheck,
  Plus,
  Trash2,
  Printer,
  Save,
  Receipt,
} from 'lucide-react'
import { apiClient } from '@/lib/api'
import { clinicConfig } from '@/config/clinic'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'

interface PatientInfo {
  id: string
  name: string
  phone: string
  age?: number | null
  gender?: string | null
  blood_group?: string | null
  occupation?: string | null
  allergies?: string | null
  chronic_conditions?: string | null
}

interface DoctorItem {
  id: string
  name: string
}

interface MedicineOption {
  id: string
  name: string
  form: string
  strength: string
  default_instructions?: string | null
}

interface RxDraftItem {
  medicine_name: string
  dosage: string
  frequency: string
  duration: string
  instructions: string
}

const COMMON_MEDICINES: MedicineOption[] = [
  { id: 'c1', name: 'Paracetamol', form: 'Tab', strength: '650mg', default_instructions: 'After food (SOS / Fever)' },
  { id: 'c2', name: 'Paracetamol', form: 'Tab', strength: '500mg', default_instructions: 'After food' },
  { id: 'c3', name: 'Pantoprazole', form: 'Tab', strength: '40mg', default_instructions: 'Before breakfast' },
  { id: 'c4', name: 'Pan-D (Pantoprazole + Domperidone)', form: 'Cap', strength: '40mg/30mg', default_instructions: 'Before breakfast' },
  { id: 'c5', name: 'Amoxicillin + Clavulanic Acid (Augmentin)', form: 'Tab', strength: '625mg', default_instructions: 'After food' },
  { id: 'c6', name: 'Amoxicillin', form: 'Cap', strength: '500mg', default_instructions: 'After food' },
  { id: 'c7', name: 'Azithromycin', form: 'Tab', strength: '500mg', default_instructions: 'Once daily after food' },
  { id: 'c8', name: 'Cetirizine', form: 'Tab', strength: '10mg', default_instructions: 'At bedtime' },
  { id: 'c9', name: 'Levocetirizine', form: 'Tab', strength: '5mg', default_instructions: 'At bedtime' },
  { id: 'c10', name: 'Montelukast + Levocetirizine', form: 'Tab', strength: '10mg/5mg', default_instructions: 'At bedtime' },
  { id: 'c11', name: 'Ibuprofen', form: 'Tab', strength: '400mg', default_instructions: 'After food' },
  { id: 'c12', name: 'Diclofenac', form: 'Tab', strength: '50mg', default_instructions: 'After food' },
  { id: 'c13', name: 'Dolo 650', form: 'Tab', strength: '650mg', default_instructions: 'After food' },
  { id: 'c14', name: 'Metformin', form: 'Tab', strength: '500mg', default_instructions: 'With meals' },
  { id: 'c15', name: 'Atorvastatin', form: 'Tab', strength: '10mg', default_instructions: 'At bedtime' },
  { id: 'c16', name: 'Amlodipine', form: 'Tab', strength: '5mg', default_instructions: 'Once daily morning' },
  { id: 'c17', name: 'Omeprazole', form: 'Cap', strength: '20mg', default_instructions: 'Before breakfast' },
  { id: 'c18', name: 'ORS Powder', form: 'Sachet', strength: '21.8g', default_instructions: 'Dissolve in 1L water' },
  { id: 'c19', name: 'Vitamin D3', form: 'Cap', strength: '60000 IU', default_instructions: 'Once weekly after meal' },
  { id: 'c20', name: 'Vitamin B-Complex', form: 'Cap', strength: 'Standard', default_instructions: 'Once daily after food' },
]

interface ClinicSettingsInfo {
  clinic_name: string
  doctor_name: string
  qualification?: string
  registration_no?: string
  phone?: string
  address?: string
  rx_header_note?: string
  rx_footer_note?: string
}

export const Consultation: React.FC = () => {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const appointmentId = searchParams.get('appointment_id') || ''
  const initialPatientId = searchParams.get('patient_id') || ''

  const [patientIdInput, setPatientIdInput] = useState(initialPatientId.toUpperCase())
  const [pickerSearch, setPickerSearch] = useState('')
  const [patient, setPatient] = useState<PatientInfo | null>(null)
  const [isLookingUp, setIsLookingUp] = useState(false)

  // Vitals & SOAP
  const [vitals, setVitals] = useState({ bp: '', pulse: '', temp: '', weight: '', spo2: '' })
  const [chiefComplaint, setChiefComplaint] = useState('')
  const [subjective, setSubjective] = useState('')
  const [objective, setObjective] = useState('')
  const [diagnosis, setDiagnosis] = useState('')
  const [plan, setPlan] = useState('')
  const [followUpDate, setFollowUpDate] = useState('')

  // Prescription items
  const [rxItems, setRxItems] = useState<RxDraftItem[]>([
    { medicine_name: '', dosage: '', frequency: '1-0-1', duration: '5 days', instructions: 'After food' },
  ])
  const [activeMedIdx, setActiveMedIdx] = useState<number | null>(null)
  const [rxNotes, setRxNotes] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  const { data: doctors = [] } = useQuery({
    queryKey: ['doctors'],
    queryFn: () => apiClient<DoctorItem[]>('/api/clinic/doctors'),
  })
  const [doctorId, setDoctorId] = useState('')

  useEffect(() => {
    if (!doctorId && doctors.length > 0) setDoctorId(doctors[0].id)
  }, [doctors, doctorId])

  const { data: settings } = useQuery({
    queryKey: ['clinic-settings'],
    queryFn: () => apiClient<ClinicSettingsInfo>('/api/clinic/settings'),
  })

  const { data: medicines = [] } = useQuery({
    queryKey: ['medicines'],
    queryFn: () => apiClient<MedicineOption[]>('/api/clinic/medicines'),
  })

  const { data: pickerPatients } = useQuery({
    queryKey: ['patients-consult-picker', pickerSearch],
    queryFn: () =>
      apiClient<{ patients: PatientInfo[] }>(
        `/api/clinic/patients?limit=8${
          pickerSearch.trim() ? `&search=${encodeURIComponent(pickerSearch.trim())}` : ''
        }`
      ),
    enabled: !patient,
  })

  const lookupPatient = async (rawId: string) => {
    const clean = rawId.trim().toUpperCase()
    if (!clean) return
    setIsLookingUp(true)
    try {
      const p = await apiClient<PatientInfo>(`/api/clinic/patients/${encodeURIComponent(clean)}`)
      setPatient(p)
      setPatientIdInput(p.id)
    } catch {
      toast.error(`Patient "${clean}" not found`)
    } finally {
      setIsLookingUp(false)
    }
  }

  useEffect(() => {
    if (initialPatientId) {
      lookupPatient(initialPatientId)
    }
  }, [initialPatientId])

  const saveVisitMutation = useMutation({
    mutationFn: async () => {
      if (!patient) throw new Error('Select a patient by Patient ID first')
      if (!doctorId) throw new Error('No doctor profile available')
      if (!chiefComplaint.trim()) throw new Error('Chief complaint is required')

      setIsSaving(true)
      const consultRes = await apiClient<{ id: string }>('/api/clinic/consultations', {
        method: 'POST',
        body: JSON.stringify({
          appointment_id: appointmentId || undefined,
          patient_id: patient.id,
          doctor_id: doctorId,
          vitals_json: JSON.stringify(vitals),
          chief_complaint: chiefComplaint.trim(),
          soap_subjective: subjective.trim() || undefined,
          soap_objective: objective.trim() || undefined,
          soap_assessment: diagnosis.trim() || undefined,
          soap_plan: plan.trim() || undefined,
          diagnosis: diagnosis.trim() || undefined,
          follow_up_date: followUpDate.trim() || undefined,
        }),
      })

      const validMeds = rxItems.filter((r) => r.medicine_name.trim())
      if (validMeds.length > 0) {
        await apiClient('/api/clinic/prescriptions', {
          method: 'POST',
          body: JSON.stringify({
            consultation_id: consultRes.id,
            patient_id: patient.id,
            doctor_id: doctorId,
            instructions: rxNotes.trim() || undefined,
            items: validMeds.map((m) => ({
              medicine_name: m.medicine_name.trim(),
              dosage: m.dosage.trim() || '-',
              frequency: m.frequency.trim() || '-',
              duration: m.duration.trim() || '-',
              instructions: m.instructions.trim() || '-',
            })),
          }),
        })
      }

      return consultRes
    },
    onSuccess: () => {
      setIsSaving(false)
      queryClient.invalidateQueries({ queryKey: ['appointments'] })
      queryClient.invalidateQueries({ queryKey: ['analytics-dashboard'] })
      toast.success('Consultation & prescription saved to patient record')
    },
    onError: (err: Error) => {
      setIsSaving(false)
      toast.error(err.message || 'Failed to save consultation')
    },
  })

  const handlePrintRx = () => {
    requestAnimationFrame(() => {
      setTimeout(() => {
        window.print()
      }, 80)
    })
  }

  return (
    <div className="space-y-6">
      <div className="print:hidden space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Consultation &amp; Rx Pad</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              Record vitals, clinical diagnosis, and issue digital/printable prescriptions.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {patient && (
              <Button
                variant="outline"
                onClick={() => navigate(`/billing?patient_id=${encodeURIComponent(patient.id)}`)}
                className="rounded-[10px]"
              >
                <Receipt className="h-4 w-4 mr-1.5" />
                Bill Patient
              </Button>
            )}
            <Button variant="outline" onClick={handlePrintRx} className="rounded-[10px]">
              <Printer className="h-4 w-4 mr-1.5" />
              Print Rx
            </Button>
            <Button
              disabled={!patient || isSaving}
              onClick={() => saveVisitMutation.mutate()}
              className="rounded-[10px]"
            >
              <Save className="h-4 w-4 mr-1.5" />
              {isSaving ? 'Saving...' : 'Complete & Save Visit'}
            </Button>
          </div>
        </div>

        {/* Patient Selector Strip */}
        <Card className="rounded-[12px]">
          <CardContent className="pt-5">
            {!patient ? (
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row gap-2 max-w-lg">
                  <Input
                    value={patientIdInput}
                    onChange={(e) => setPatientIdInput(e.target.value.toUpperCase())}
                    placeholder="Enter Patient ID (e.g. PFH-101)"
                    className="font-mono uppercase"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isLookingUp || !patientIdInput.trim()}
                    onClick={() => lookupPatient(patientIdInput)}
                  >
                    <Search className="h-4 w-4 mr-1.5" />
                    Load Patient
                  </Button>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <input
                    type="text"
                    value={pickerSearch}
                    onChange={(e) => setPickerSearch(e.target.value)}
                    placeholder="Or filter registered patients..."
                    className="text-xs px-2.5 py-1.5 rounded border bg-background w-56"
                  />
                  {(pickerPatients?.patients ?? []).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setPatient(p)
                        setPatientIdInput(p.id)
                      }}
                      className="text-xs px-2.5 py-1 rounded border bg-muted/40 hover:border-primary cursor-pointer flex items-center gap-1.5"
                    >
                      <span className="font-mono font-bold text-primary">{p.id}</span>
                      <span>{p.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <UserCheck className="h-4 w-4 text-emerald-500" />
                    <Badge className="font-mono">{patient.id}</Badge>
                    <span className="font-bold text-base">{patient.name}</span>
                    {patient.age != null && <Badge variant="outline">{patient.age} yrs</Badge>}
                    {patient.gender && <Badge variant="outline" className="capitalize">{patient.gender}</Badge>}
                    {patient.blood_group && <Badge variant="outline">{patient.blood_group}</Badge>}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {patient.phone}
                    {patient.allergies ? ` · Allergies: ${patient.allergies}` : ''}
                    {patient.chronic_conditions ? ` · Chronic: ${patient.chronic_conditions}` : ''}
                  </p>
                </div>
                <Button size="sm" variant="ghost" onClick={() => setPatient(null)}>
                  Switch Patient
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Vitals & Clinical Assessment */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Card className="lg:col-span-5 rounded-[12px]">
            <CardHeader>
              <CardTitle className="text-base">Vitals &amp; Clinical Notes</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3.5">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="text-[11px] font-medium mb-1 block">BP (mmHg)</label>
                  <Input
                    value={vitals.bp}
                    onChange={(e) => setVitals({ ...vitals, bp: e.target.value })}
                    placeholder="120/80"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium mb-1 block">Pulse (bpm)</label>
                  <Input
                    value={vitals.pulse}
                    onChange={(e) => setVitals({ ...vitals, pulse: e.target.value })}
                    placeholder="76"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium mb-1 block">Temp (°F)</label>
                  <Input
                    value={vitals.temp}
                    onChange={(e) => setVitals({ ...vitals, temp: e.target.value })}
                    placeholder="98.6"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium mb-1 block">SpO2 (%)</label>
                  <Input
                    value={vitals.spo2}
                    onChange={(e) => setVitals({ ...vitals, spo2: e.target.value })}
                    placeholder="99"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium mb-1 block">Weight (kg)</label>
                  <Input
                    value={vitals.weight}
                    onChange={(e) => setVitals({ ...vitals, weight: e.target.value })}
                    placeholder="68"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-medium mb-1 block">Chief Complaint *</label>
                <Input
                  value={chiefComplaint}
                  onChange={(e) => setChiefComplaint(e.target.value)}
                  placeholder="Primary symptoms presented today"
                  required
                />
              </div>
              <div>
                <label className="text-xs font-medium mb-1 block">History / Subjective Notes</label>
                <Input
                  value={subjective}
                  onChange={(e) => setSubjective(e.target.value)}
                  placeholder="Duration, onset, severity"
                />
              </div>
              <div>
                <label className="text-xs font-medium mb-1 block">Examination / Objective Findings</label>
                <Input
                  value={objective}
                  onChange={(e) => setObjective(e.target.value)}
                  placeholder="Physical examination notes"
                />
              </div>
              <div>
                <label className="text-xs font-medium mb-1 block">Diagnosis / Assessment</label>
                <Input
                  value={diagnosis}
                  onChange={(e) => setDiagnosis(e.target.value)}
                  placeholder="Confirmed or provisional diagnosis"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium mb-1 block">Care Plan / Advice</label>
                  <Input
                    value={plan}
                    onChange={(e) => setPlan(e.target.value)}
                    placeholder="Hydration, rest, labs..."
                  />
                </div>
                <div>
                  <label className="text-xs font-medium mb-1 block">Follow-Up Date</label>
                  <Input
                    type="date"
                    value={followUpDate}
                    onChange={(e) => setFollowUpDate(e.target.value)}
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Digital Rx Pad */}
          <Card className="lg:col-span-7 rounded-[12px]">
            <CardHeader className="flex flex-row items-center justify-between space-y-0">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  <Stethoscope className="h-4 w-4 text-primary" />
                  Digital Prescription (℞)
                </CardTitle>
                <CardDescription>Add medications synced directly to the Patient Portal.</CardDescription>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  setRxItems([
                    ...rxItems,
                    {
                      medicine_name: '',
                      dosage: '',
                      frequency: '1-0-1',
                      duration: '5 days',
                      instructions: 'After food',
                    },
                  ])
                }
                className="rounded-[8px]"
              >
                <Plus className="h-3.5 w-3.5 mr-1" />
                Add Medicine
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              {medicines.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pb-1">
                  {medicines.slice(0, 6).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        const label = `${m.name} ${m.strength}`.trim()
                        setRxItems([
                          ...rxItems.filter((r) => r.medicine_name.trim()),
                          {
                            medicine_name: label,
                            dosage: m.strength,
                            frequency: '1-0-1',
                            duration: '5 days',
                            instructions: m.default_instructions || 'After food',
                          },
                        ])
                      }}
                      className="text-[11px] px-2 py-0.5 rounded border bg-muted/40 hover:border-primary cursor-pointer"
                    >
                      + {m.name} {m.strength}
                    </button>
                  ))}
                </div>
              )}

              {rxItems.map((item, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-[10px] border bg-muted/20 space-y-2.5"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                    <div className="sm:col-span-6 relative">
                      <label className="text-[11px] font-medium mb-1 block">Medicine Name</label>
                      <Input
                        placeholder="Type e.g. para... for recommendations"
                        value={item.medicine_name}
                        onFocus={() => setActiveMedIdx(idx)}
                        onBlur={() => setTimeout(() => setActiveMedIdx((cur) => (cur === idx ? null : cur)), 180)}
                        onChange={(e) => {
                          const copy = [...rxItems]
                          copy[idx].medicine_name = e.target.value
                          setRxItems(copy)
                          setActiveMedIdx(idx)
                        }}
                      />
                      {activeMedIdx === idx && item.medicine_name.trim().length > 0 && (() => {
                        const q = item.medicine_name.trim().toLowerCase()
                        const merged = [...medicines, ...COMMON_MEDICINES]
                        const seen = new Set<string>()
                        const matches = merged.filter((m) => {
                          const full = `${m.name} ${m.strength}`.trim()
                          const key = full.toLowerCase()
                          if (seen.has(key)) return false
                          seen.add(key)
                          return key.includes(q)
                        }).slice(0, 8)
                        if (matches.length === 0) return null
                        return (
                          <div className="absolute left-0 right-0 top-full mt-1 z-30 rounded-lg border border-border bg-card shadow-lg max-h-52 overflow-y-auto divide-y divide-border">
                            {matches.map((m) => {
                              const full = `${m.name} ${m.strength}`.trim()
                              return (
                                <button
                                  key={m.id + full}
                                  type="button"
                                  onMouseDown={(e) => {
                                    e.preventDefault()
                                    const copy = [...rxItems]
                                    copy[idx] = {
                                      ...copy[idx],
                                      medicine_name: full,
                                      dosage: m.strength || copy[idx].dosage,
                                      instructions: m.default_instructions || copy[idx].instructions,
                                    }
                                    setRxItems(copy)
                                    setActiveMedIdx(null)
                                  }}
                                  className="w-full text-left px-3 py-2 text-xs hover:bg-muted flex items-center justify-between gap-2 cursor-pointer"
                                >
                                  <span className="font-medium text-foreground">{full}</span>
                                  <span className="text-[10px] text-muted-foreground shrink-0">{m.form}</span>
                                </button>
                              )
                            })}
                          </div>
                        )
                      })()}
                    </div>
                    <div className="sm:col-span-3">
                      <label className="text-[11px] font-medium mb-1 block">Dosage</label>
                      <Input
                        placeholder="650mg / 1 tab"
                        value={item.dosage}
                        onChange={(e) => {
                          const copy = [...rxItems]
                          copy[idx].dosage = e.target.value
                          setRxItems(copy)
                        }}
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="text-[11px] font-medium mb-1 block">Frequency</label>
                      <Input
                        placeholder="1-0-1"
                        value={item.frequency}
                        onChange={(e) => {
                          const copy = [...rxItems]
                          copy[idx].frequency = e.target.value
                          setRxItems(copy)
                        }}
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                    <div className="sm:col-span-4">
                      <label className="text-[11px] font-medium mb-1 block">Duration</label>
                      <Input
                        placeholder="5 days"
                        value={item.duration}
                        onChange={(e) => {
                          const copy = [...rxItems]
                          copy[idx].duration = e.target.value
                          setRxItems(copy)
                        }}
                      />
                    </div>
                    <div className="sm:col-span-7">
                      <label className="text-[11px] font-medium mb-1 block">Instructions</label>
                      <Input
                        placeholder="After food / Before sleep"
                        value={item.instructions}
                        onChange={(e) => {
                          const copy = [...rxItems]
                          copy[idx].instructions = e.target.value
                          setRxItems(copy)
                        }}
                      />
                    </div>
                    <div className="sm:col-span-1 flex justify-end">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="text-destructive h-10 w-10"
                        disabled={rxItems.length === 1}
                        onClick={() => setRxItems(rxItems.filter((_, i) => i !== idx))}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </div>
              ))}

              <div>
                <label className="text-xs font-medium mb-1 block">General Rx Instructions</label>
                <Input
                  value={rxNotes}
                  onChange={(e) => setRxNotes(e.target.value)}
                  placeholder="Diet, lifestyle, warning signs..."
                />
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Print-Only Prescription Letterhead */}
      <div className="hidden print:block p-8 bg-white text-black max-w-3xl mx-auto font-sans">
        <div className="border-b-2 border-black pb-4 flex justify-between items-start">
          <div>
            <h1 className="text-2xl font-bold">{settings?.clinic_name || clinicConfig.clinicName}</h1>
            {settings?.rx_header_note && (
              <p className="text-xs text-neutral-600">{settings.rx_header_note}</p>
            )}
            <p className="text-xs text-neutral-600">{settings?.address || clinicConfig.address}</p>
            <p className="text-xs text-neutral-600">Phone: {settings?.phone || clinicConfig.phone}</p>
          </div>
          <div className="text-right">
            <h2 className="text-lg font-bold">{settings?.doctor_name || clinicConfig.doctorName}</h2>
            <p className="text-xs text-neutral-600">{settings?.qualification || clinicConfig.speciality}</p>
            <p className="text-xs font-mono">
              Reg No: {settings?.registration_no || clinicConfig.regNumber}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-4 gap-3 py-3 border-b border-neutral-300 text-xs">
          <div>
            Patient ID: <strong className="font-mono">{patient?.id || '-'}</strong>
          </div>
          <div>
            Name: <strong>{patient?.name || '-'}</strong>
          </div>
          <div>
            Age/Gender:{' '}
            <strong>
              {patient?.age ?? '-'} / {patient?.gender || '-'}
            </strong>
          </div>
          <div>
            Date: <strong>{new Date().toLocaleDateString()}</strong>
          </div>
        </div>

        {(diagnosis || chiefComplaint) && (
          <div className="py-3 border-b border-neutral-300 text-xs space-y-1">
            <div>
              <strong>Chief Complaint:</strong> {chiefComplaint}
            </div>
            {diagnosis && (
              <div>
                <strong>Diagnosis:</strong> {diagnosis}
              </div>
            )}
          </div>
        )}

        <div className="py-4">
          <div className="text-xl font-serif font-bold mb-2">℞</div>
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
              {rxItems
                .filter((i) => i.medicine_name.trim())
                .map((m, idx) => (
                  <tr key={idx}>
                    <td className="p-2 font-semibold">{m.medicine_name}</td>
                    <td className="p-2">{m.dosage}</td>
                    <td className="p-2">{m.frequency}</td>
                    <td className="p-2">{m.duration}</td>
                    <td className="p-2">{m.instructions}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>

        {followUpDate && (
          <p className="text-xs mt-2">
            <strong>Follow-Up Date:</strong> {followUpDate}
          </p>
        )}

        <div className="mt-16 pt-4 border-t border-neutral-300 flex justify-between items-end text-xs">
          <span className="text-neutral-500">
            {settings?.rx_footer_note || 'Digitally generated prescription'}
          </span>
          <div className="text-right">
            <div className="font-bold">{settings?.doctor_name || clinicConfig.doctorName}</div>
            <div className="text-neutral-500">Authorized Medical Practitioner</div>
          </div>
        </div>
      </div>
    </div>
  )
}
