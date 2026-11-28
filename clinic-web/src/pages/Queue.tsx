import React, { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  Ticket,
  Play,
  CheckCircle2,
  XCircle,
  Search,
  UserCheck,
  Printer,
  Stethoscope,
  Clock,
} from 'lucide-react'
import { apiClient } from '@/lib/api'
import { clinicConfig } from '@/config/clinic'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

interface QueueTokenItem {
  id: string
  queue_date: string
  token_number: number
  patient_id: string
  patient_name: string
  doctor_id?: string | null
  doctor_name?: string | null
  status: string
  created_at: string
}

interface DoctorItem {
  id: string
  name: string
}

interface PatientSummary {
  id: string
  name: string
  phone: string
  age?: number | null
}

export const Queue: React.FC = () => {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const todayStr = new Date().toLocaleDateString('en-CA')

  const [patientIdInput, setPatientIdInput] = useState('')
  const [pickerSearch, setPickerSearch] = useState('')
  const [verifiedPatient, setVerifiedPatient] = useState<PatientSummary | null>(null)
  const [lookupError, setLookupError] = useState('')
  const [isLookingUp, setIsLookingUp] = useState(false)
  const [doctorId, setDoctorId] = useState('')
  const [printingToken, setPrintingToken] = useState<QueueTokenItem | null>(null)

  const { data: tokens = [], isLoading } = useQuery({
    queryKey: ['queue', todayStr],
    queryFn: () =>
      apiClient<QueueTokenItem[]>(`/api/clinic/queue?date=${encodeURIComponent(todayStr)}`),
    refetchInterval: 15_000,
  })

  const { data: doctors = [] } = useQuery({
    queryKey: ['doctors'],
    queryFn: () => apiClient<DoctorItem[]>('/api/clinic/doctors'),
  })

  const { data: pickerPatients } = useQuery({
    queryKey: ['patients-queue-picker', pickerSearch],
    queryFn: () =>
      apiClient<{ patients: PatientSummary[] }>(
        `/api/clinic/patients?limit=8${
          pickerSearch.trim() ? `&search=${encodeURIComponent(pickerSearch.trim())}` : ''
        }`
      ),
  })

  useEffect(() => {
    if (!doctorId && doctors.length > 0) {
      setDoctorId(doctors[0].id)
    }
  }, [doctors, doctorId])

  const handleLookupPatient = async (rawId: string) => {
    const clean = rawId.trim().toUpperCase()
    if (!clean) return
    setIsLookingUp(true)
    setLookupError('')
    try {
      const p = await apiClient<PatientSummary>(`/api/clinic/patients/${encodeURIComponent(clean)}`)
      setVerifiedPatient(p)
      setPatientIdInput(p.id)
    } catch {
      setVerifiedPatient(null)
      setLookupError(`No registered patient found with ID "${clean}".`)
    } finally {
      setIsLookingUp(false)
    }
  }

  const issueMutation = useMutation({
    mutationFn: (payload: { patient_id: string; doctor_id?: string; date: string }) =>
      apiClient<{ id: string; token_number: number; status: string }>('/api/clinic/queue/token', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['queue', todayStr] })
      setVerifiedPatient(null)
      setPatientIdInput('')
      toast.success(`Issued Token #${res.token_number}`)
    },
    onError: (err: Error) => toast.error(err.message || 'Failed to issue token'),
  })

  const updateStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiClient(`/api/clinic/queue/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['queue', todayStr] })
    },
    onError: (err: Error) => toast.error(err.message || 'Failed to update token status'),
  })

  const handleIssueToken = (e: React.FormEvent) => {
    e.preventDefault()
    if (!verifiedPatient) {
      toast.error('Please verify a Patient ID first')
      return
    }
    issueMutation.mutate({
      patient_id: verifiedPatient.id,
      doctor_id: doctorId || undefined,
      date: todayStr,
    })
  }

  const handlePrintToken = (tok: QueueTokenItem) => {
    setPrintingToken(tok)
    requestAnimationFrame(() => {
      setTimeout(() => {
        window.print()
      }, 80)
    })
  }

  const inConsult = tokens.find((t) => t.status === 'in_consult')
  const waitingCount = tokens.filter((t) => t.status === 'waiting').length

  return (
    <div className="space-y-6">
      <div className="print:hidden space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Walk-In Queue &amp; Tokens</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              Issue live OPD tokens using Patient ID and track consultation progression.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="info" className="px-3 py-1">
              {waitingCount} Waiting
            </Badge>
            {inConsult && (
              <Badge variant="warning" className="px-3 py-1">
                Serving Token #{inConsult.token_number} ({inConsult.patient_id})
              </Badge>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Issue Walk-In Token Card */}
          <Card className="lg:col-span-5 rounded-[12px]">
            <CardHeader>
              <CardTitle className="text-base">Issue Walk-In Token</CardTitle>
              <CardDescription>Look up registered Patient ID to generate today&apos;s token.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleIssueToken} className="space-y-4">
                <div>
                  <label className="text-xs font-medium mb-1 block">Patient ID *</label>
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
                      onClick={() => handleLookupPatient(patientIdInput)}
                    >
                      <Search className="h-4 w-4 mr-1" />
                      {isLookingUp ? '...' : 'Lookup'}
                    </Button>
                  </div>
                  {lookupError && <p className="text-xs text-destructive mt-1.5">{lookupError}</p>}
                </div>

                {!verifiedPatient && (
                  <div className="rounded-[8px] border bg-muted/30 p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-muted-foreground">
                        Quick pick patient:
                      </span>
                      <input
                        type="text"
                        value={pickerSearch}
                        onChange={(e) => setPickerSearch(e.target.value)}
                        placeholder="Filter..."
                        className="text-xs px-2 py-1 rounded border bg-background w-36"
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
                          className="text-xs px-2 py-1 rounded border bg-background hover:border-primary cursor-pointer flex items-center gap-1.5"
                        >
                          <span className="font-mono font-bold text-primary">{p.id}</span>
                          <span>{p.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {verifiedPatient && (
                  <div className="rounded-[10px] border border-emerald-500/30 bg-emerald-500/10 p-3 flex items-center justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <UserCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                        <span className="font-mono font-bold text-xs">{verifiedPatient.id}</span>
                        <span className="font-semibold text-sm">{verifiedPatient.name}</span>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">{verifiedPatient.phone}</p>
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
                      Clear
                    </Button>
                  </div>
                )}

                {doctors.length > 0 && (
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
                )}

                <Button
                  type="submit"
                  disabled={!verifiedPatient || issueMutation.isPending}
                  className="w-full rounded-[10px]"
                >
                  <Ticket className="h-4 w-4 mr-2" />
                  {issueMutation.isPending ? 'Issuing Token...' : 'Issue Queue Token'}
                </Button>
              </form>
            </CardContent>
          </Card>

          {/* Live Queue List */}
          <Card className="lg:col-span-7 rounded-[12px]">
            <CardHeader className="pb-3 border-b">
              <CardTitle className="text-base">Today&apos;s Live Queue ({todayStr})</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {isLoading ? (
                <div className="p-4 space-y-3">
                  {[1, 2, 3].map((n) => (
                    <Skeleton key={n} className="h-14 w-full" />
                  ))}
                </div>
              ) : tokens.length === 0 ? (
                <div className="py-12 text-center space-y-2 text-muted-foreground">
                  <Clock className="h-9 w-9 mx-auto opacity-40" />
                  <p className="text-sm font-medium">No walk-in tokens issued today</p>
                </div>
              ) : (
                <div className="divide-y">
                  {tokens.map((tok) => (
                    <div
                      key={tok.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-[10px] bg-primary/15 text-primary font-mono font-bold flex items-center justify-center shrink-0">
                          #{tok.token_number}
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <Badge className="font-mono text-xs">{tok.patient_id}</Badge>
                            <span className="font-semibold text-sm">{tok.patient_name}</span>
                            <Badge
                              variant={
                                tok.status === 'in_consult'
                                  ? 'warning'
                                  : tok.status === 'completed'
                                  ? 'success'
                                  : tok.status === 'cancelled'
                                  ? 'destructive'
                                  : 'info'
                              }
                              className="capitalize"
                            >
                              {tok.status.replace('_', ' ')}
                            </Badge>
                          </div>
                          {tok.doctor_name && (
                            <p className="text-xs text-muted-foreground mt-0.5">
                              Dr. {tok.doctor_name}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        {tok.status === 'waiting' && (
                          <Button
                            size="sm"
                            onClick={() =>
                              updateStatusMutation.mutate({ id: tok.id, status: 'in_consult' })
                            }
                            className="h-8 rounded-[8px]"
                          >
                            <Play className="h-3.5 w-3.5 mr-1" />
                            Call In
                          </Button>
                        )}
                        {tok.status === 'in_consult' && (
                          <>
                            <Button
                              size="sm"
                              onClick={() =>
                                navigate(
                                  `/consultation?patient_id=${encodeURIComponent(tok.patient_id)}`
                                )
                              }
                              className="h-8 rounded-[8px]"
                            >
                              <Stethoscope className="h-3.5 w-3.5 mr-1" />
                              Consult
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                updateStatusMutation.mutate({ id: tok.id, status: 'completed' })
                              }
                              className="h-8 rounded-[8px]"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                              Done
                            </Button>
                          </>
                        )}
                        {(tok.status === 'waiting' || tok.status === 'in_consult') && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              updateStatusMutation.mutate({ id: tok.id, status: 'cancelled' })
                            }
                            className="h-8 px-2 text-destructive"
                          >
                            <XCircle className="h-4 w-4" />
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handlePrintToken(tok)}
                          className="h-8 px-2"
                          title="Print Token Slip"
                        >
                          <Printer className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Print-Only Token Slip */}
      {printingToken && (
        <div className="hidden print:block p-6 bg-white text-black max-w-xs mx-auto text-center border border-black font-sans">
          <h2 className="font-bold text-base">{clinicConfig.clinicName}</h2>
          <p className="text-xs text-neutral-600">{printingToken.queue_date}</p>
          <div className="text-4xl font-black my-4">#{printingToken.token_number}</div>
          <div className="text-sm font-bold">{printingToken.patient_name}</div>
          <div className="font-mono text-xs mt-1">Patient ID: {printingToken.patient_id}</div>
        </div>
      )}
    </div>
  )
}
