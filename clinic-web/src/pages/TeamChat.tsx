import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Send, Stethoscope, Users, MessageSquare, Search, Lock, ImagePlus, X } from 'lucide-react'
import { toast } from 'sonner'
import { apiClient, tokenStorage } from '@/lib/api'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'

interface PatientThread {
  id: string
  name: string
  phone: string
}

interface PatientChatMessage {
  id: string
  patient_id: string
  patient_name: string
  channel_type: 'doctor' | 'staff'
  doctor_id: string
  sender_type: 'patient' | 'doctor' | 'staff'
  sender_id: string
  sender_name: string
  message: string
  image_data?: string
  created_at: string
}

export const TeamChat: React.FC = () => {
  const qc = useQueryClient()
  const currentUser = tokenStorage.getUser()
  const isStaffRole = currentUser?.role === 'staff' || currentUser?.role === 'receptionist'
  const channelLabel = isStaffRole ? 'Staff & Reception Managerial Chat' : 'Doctor Clinical Chat'

  const [search, setSearch] = useState('')
  const [selectedPatientId, setSelectedPatientId] = useState('')
  const [draft, setDraft] = useState('')
  const [pendingImage, setPendingImage] = useState('')
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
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
      if (typeof reader.result === 'string') setPendingImage(reader.result)
    }
    reader.readAsDataURL(file)
  }

  const { data: patients = [] } = useQuery({
    queryKey: ['chat-patients'],
    queryFn: () => apiClient<PatientThread[]>('/api/clinic/chat/patients'),
  })

  useEffect(() => {
    if (!selectedPatientId && patients.length > 0) {
      setSelectedPatientId(patients[0].id)
    }
  }, [patients, selectedPatientId])

  const filteredPatients = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return patients
    return patients.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q)
    )
  }, [patients, search])

  const selectedPatient = patients.find((p) => p.id === selectedPatientId)

  const { data: messages = [] } = useQuery({
    queryKey: ['clinic-patient-messages', selectedPatientId],
    enabled: Boolean(selectedPatientId),
    queryFn: () =>
      apiClient<PatientChatMessage[]>(
        `/api/clinic/chat/patient-messages?patient_id=${encodeURIComponent(selectedPatientId)}`
      ),
    refetchInterval: 4000,
  })

  const sendMutation = useMutation({
    mutationFn: (payload: { patient_id: string; message: string; image_data?: string }) =>
      apiClient<PatientChatMessage>('/api/clinic/chat/patient-messages', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      setDraft('')
      setPendingImage('')
      qc.invalidateQueries({ queryKey: ['clinic-patient-messages', selectedPatientId] })
    },
    onError: (err: Error) => toast.error(err.message || 'Failed to send message'),
  })

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Patient Messages</h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            {isStaffRole
              ? 'Managerial, scheduling & billing chat with patients. Clinical doctor chats remain private.'
              : 'Private clinical chat with patients. Front-desk managerial chats are separated.'}
          </p>
        </div>
        <Badge variant="outline" className="gap-1.5 self-start sm:self-center text-xs py-1 px-2.5">
          <Lock className="h-3 w-3 text-primary" />
          {channelLabel}
        </Badge>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Patient List */}
        <Card className="lg:col-span-4 rounded-[12px] flex flex-col h-[calc(100vh-9.5rem)] min-h-[520px]">
          <CardHeader className="pb-3 border-b border-border space-y-2.5">
            <CardTitle className="text-sm">Select Patient</CardTitle>
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name, ID, or phone..."
                className="pl-8 h-8 text-xs"
              />
            </div>
          </CardHeader>
          <CardContent className="flex-1 overflow-y-auto p-2 space-y-1">
            {filteredPatients.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-8">No patients found.</p>
            ) : (
              filteredPatients.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedPatientId(p.id)}
                  className={`w-full text-left px-3 py-2.5 rounded-lg text-xs transition-colors cursor-pointer ${
                    selectedPatientId === p.id
                      ? 'bg-primary/10 border border-primary/30 text-foreground font-semibold'
                      : 'hover:bg-muted text-foreground'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate">{p.name}</span>
                    <span className="font-mono text-[10px] text-muted-foreground shrink-0">
                      {p.id}
                    </span>
                  </div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">{p.phone}</div>
                </button>
              ))
            )}
          </CardContent>
        </Card>

        {/* Active Conversation Window */}
        <Card className="lg:col-span-8 rounded-[12px] flex flex-col h-[calc(100vh-9.5rem)] min-h-[520px]">
          <CardHeader className="pb-3 border-b border-border flex flex-row items-center justify-between space-y-0">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-lg bg-primary/15 text-primary flex items-center justify-center">
                {isStaffRole ? <Users className="h-4 w-4" /> : <Stethoscope className="h-4 w-4" />}
              </div>
              <div>
                <CardTitle className="text-base">
                  {selectedPatient ? selectedPatient.name : 'Select a patient'}
                </CardTitle>
                <CardDescription className="text-xs">
                  {selectedPatient
                    ? `${selectedPatient.id} · ${channelLabel}`
                    : 'Choose a patient from the left to view messages'}
                </CardDescription>
              </div>
            </div>
          </CardHeader>

          <CardContent className="flex-1 overflow-y-auto p-4 space-y-3 bg-secondary/30">
            {!selectedPatientId ? (
              <div className="h-full flex flex-col items-center justify-center text-xs text-muted-foreground gap-2">
                <MessageSquare className="h-7 w-7 opacity-40" />
                <p>Select a patient to start chatting.</p>
              </div>
            ) : messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-xs text-muted-foreground gap-2">
                <MessageSquare className="h-7 w-7 opacity-40" />
                <p>No messages in this {isStaffRole ? 'staff' : 'doctor'} thread yet.</p>
              </div>
            ) : (
              messages.map((m) => {
                const isPatient = m.sender_type === 'patient'
                return (
                  <div
                    key={m.id}
                    className={`flex flex-col ${isPatient ? 'items-start' : 'items-end'}`}
                  >
                    <div
                      className={`max-w-[80%] rounded-xl px-3.5 py-2.5 text-xs shadow-sm ${
                        isPatient
                          ? 'bg-card border border-border text-foreground'
                          : 'bg-primary text-primary-foreground'
                      }`}
                    >
                      <div className="text-[10px] opacity-80 font-semibold mb-0.5">
                        {m.sender_name} ({m.sender_type})
                      </div>
                      {m.image_data && (
                        <a
                          href={m.image_data}
                          target="_blank"
                          rel="noreferrer"
                          className="block mb-1.5"
                        >
                          <img
                            src={m.image_data}
                            alt="Attachment"
                            className="max-h-52 rounded-lg border border-black/10 object-contain bg-white/80"
                          />
                        </a>
                      )}
                      {m.message && <p className="whitespace-pre-wrap leading-relaxed">{m.message}</p>}
                    </div>
                  </div>
                )
              })
            )}
          </CardContent>

          <div className="border-t border-border bg-card">
            {pendingImage && (
              <div className="px-3 pt-2.5 flex items-center gap-2">
                <div className="relative inline-block">
                  <img
                    src={pendingImage}
                    alt="Preview"
                    className="h-14 w-14 object-cover rounded-lg border border-border"
                  />
                  <button
                    type="button"
                    onClick={() => setPendingImage('')}
                    className="absolute -top-1.5 -right-1.5 h-5 w-5 rounded-full bg-destructive text-white flex items-center justify-center shadow"
                    aria-label="Remove image"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
                <span className="text-[11px] text-muted-foreground">Image ready to send</span>
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (!selectedPatientId || (!draft.trim() && !pendingImage)) return
                sendMutation.mutate({
                  patient_id: selectedPatientId,
                  message: draft.trim(),
                  image_data: pendingImage || undefined,
                })
              }}
              className="p-3 flex items-center gap-2"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleImageSelect}
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-9 w-9 shrink-0"
                disabled={!selectedPatientId}
                title="Attach image"
                onClick={() => fileInputRef.current?.click()}
              >
                <ImagePlus className="h-4 w-4" />
              </Button>
              <Input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                disabled={!selectedPatientId}
                placeholder={
                  selectedPatient
                    ? `Reply to ${selectedPatient.name}...`
                    : 'Select a patient first...'
                }
                className="text-xs"
              />
              <Button
                type="submit"
                size="sm"
                disabled={!selectedPatientId || (!draft.trim() && !pendingImage) || sendMutation.isPending}
              >
                <Send className="h-3.5 w-3.5" />
              </Button>
            </form>
          </div>
        </Card>
      </div>
    </div>
  )
}
