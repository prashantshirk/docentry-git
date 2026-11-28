import React, { useState, useEffect } from 'react'
import { AppShell } from '@/components/layout/AppShell'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'
import {
  Dialog,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogContent,
  DialogFooter
} from '@/components/ui/dialog'
import { api } from '@/lib/api'
import {
  Users,
  UserPlus,
  Calendar,
  MessageSquare,
  Search,
  Download,
  Trash2,
  Stethoscope,
  Clock,
  Send,
  PlusCircle,
  FileText,
  Activity,
  CheckCircle2,
  AlertCircle
} from 'lucide-react'

export function AdminDashboard() {
  // Stats & Main Data State
  const [stats, setStats] = useState({ total_patients: '-', patients_today: '-' })
  const [appointments, setAppointments] = useState([])
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState(null)
  const [activeVisits, setActiveVisits] = useState([])

  // Add Patient Form State
  const [newPatient, setNewPatient] = useState({
    name: '',
    age: '',
    phone: '',
    address: '',
    problems: ''
  })
  const [addPatientSuccess, setAddPatientSuccess] = useState('')
  const [addPatientError, setAddPatientError] = useState('')

  // Modals state
  const [messagesModalOpen, setMessagesModalOpen] = useState(false)
  const [patientInfoModalOpen, setPatientInfoModalOpen] = useState(false)
  const [selectedPatientDetails, setSelectedPatientDetails] = useState(null)
  const [viewAllModalOpen, setViewAllModalOpen] = useState(false)
  const [allPatientsList, setAllPatientsList] = useState([])

  const [addVisitModalOpen, setAddVisitModalOpen] = useState(false)
  const [visitForm, setVisitForm] = useState({
    patient_id: '',
    date: new Date().toISOString().split('T')[0],
    diagnosis: '',
    prescription: '',
    notes: ''
  })

  const [bookApptModalOpen, setBookApptModalOpen] = useState(false)
  const [apptForm, setApptForm] = useState({
    patient_id: '',
    patient_name: '',
    date: '',
    time: '',
    doctor: '',
    issue: ''
  })

  // Chat State
  const [chatThreads, setChatThreads] = useState([])
  const [activeChatPatientId, setActiveChatPatientId] = useState(null)
  const [activeChatPatientName, setActiveChatPatientName] = useState('')
  const [chatMessages, setChatMessages] = useState([])
  const [chatInput, setChatInput] = useState('')

  // Initial Load
  useEffect(() => {
    loadStats()
    loadAppts()

    const chatInterval = setInterval(() => {
      if (messagesModalOpen) loadChatThreads()
    }, 5000)

    return () => clearInterval(chatInterval)
  }, [messagesModalOpen])

  // Data Loading Helpers
  const loadStats = async () => {
    const res = await api.getDashboardStats()
    if (res.success) {
      setStats({ total_patients: res.total_patients, patients_today: res.patients_today })
    }
  }

  const loadAppts = async () => {
    const res = await api.getAppointments()
    if (res.success) {
      setAppointments(res.appointments || [])
    }
  }

  const handleSearch = async () => {
    if (!searchQuery.trim()) return
    const res = await api.searchPatient(searchQuery)
    if (res.success && res.results.length > 0) {
      const patient = res.results[0]
      setSearchResults(patient)

      // Fetch visits for this patient
      const vRes = await api.getVisits(patient.id)
      if (vRes.success) {
        setActiveVisits(vRes.visits || [])
      } else {
        setActiveVisits([])
      }
    } else {
      setSearchResults(null)
      setActiveVisits([])
    }
  }

  const handleAddPatient = async (e) => {
    e.preventDefault()
    setAddPatientSuccess('')
    setAddPatientError('')

    if (!newPatient.name || !newPatient.age || !newPatient.problems) {
      setAddPatientError('Name, Age, and Problems are required')
      return
    }

    const res = await api.addPatient(newPatient)
    if (res.success) {
      setAddPatientSuccess(res.message || 'Patient record created')
      setNewPatient({ name: '', age: '', phone: '', address: '', problems: '' })
      loadStats()
      setTimeout(() => setAddPatientSuccess(''), 4000)
    } else {
      setAddPatientError(res.message || 'Failed to add patient')
    }
  }

  const handleDeletePatient = async (pid) => {
    if (!window.confirm('Are you sure you want to delete this patient record?')) return
    const res = await api.deletePatient(pid)
    if (res.success) {
      setSearchResults(null)
      setActiveVisits([])
      loadStats()
    } else {
      alert('Delete failed: ' + res.message)
    }
  }

  const handleDeleteAppt = async (id) => {
    if (!window.confirm('Cancel this appointment?')) return
    const res = await api.deleteAppointment(id)
    if (res.success) {
      loadAppts()
    } else {
      alert('Cancellation failed: ' + res.message)
    }
  }

  // Modal Triggers
  const openAddVisit = (pid) => {
    setVisitForm({
      patient_id: pid,
      date: new Date().toISOString().split('T')[0],
      diagnosis: '',
      prescription: '',
      notes: ''
    })
    setAddVisitModalOpen(true)
  }

  const submitVisit = async () => {
    if (!visitForm.diagnosis || !visitForm.date) {
      alert('Diagnosis and Date are required')
      return
    }
    const res = await api.addVisit(visitForm)
    if (res.success) {
      setAddVisitModalOpen(false)
      if (searchResults && searchResults.id === visitForm.patient_id) {
        handleSearch()
      }
    } else {
      alert('Failed to save visit')
    }
  }

  const openBookAppt = (pid, name) => {
    setApptForm({
      patient_id: pid,
      patient_name: name,
      date: '',
      time: '',
      doctor: '',
      issue: ''
    })
    setBookApptModalOpen(true)
  }

  const submitAppt = async () => {
    if (!apptForm.date || !apptForm.time) {
      alert('Date and Time are required')
      return
    }
    const res = await api.bookAppointment(apptForm)
    if (res.success) {
      setBookApptModalOpen(false)
      loadAppts()
    } else {
      alert('Failed to book appointment')
    }
  }

  const openPatientDetailsModal = async (id) => {
    const res = await api.searchPatient(id)
    if (res.success && res.results.length > 0) {
      setSelectedPatientDetails(res.results[0])
      setPatientInfoModalOpen(true)
    }
  }

  const openViewAllModal = async () => {
    setViewAllModalOpen(true)
    const res = await api.getAllPatients()
    if (res.success) {
      setAllPatientsList(res.patients || [])
    }
  }

  const openMessagesModal = () => {
    setMessagesModalOpen(true)
    loadChatThreads()
  }

  const loadChatThreads = async () => {
    const res = await api.getChatThreads()
    if (res.success) {
      setChatThreads(res.threads || [])
    }
  }

  const loadChatMessages = async (pid, name) => {
    setActiveChatPatientId(pid)
    setActiveChatPatientName(name)
    const res = await api.getAdminMessages(pid)
    if (res.success) {
      setChatMessages(res.messages || [])
    }
  }

  const sendChatMessage = async () => {
    if (!activeChatPatientId || !chatInput.trim()) return
    const res = await api.sendAdminMessage(activeChatPatientId, chatInput)
    if (res.success) {
      setChatInput('')
      loadChatMessages(activeChatPatientId, activeChatPatientName)
    }
  }

  return (
    <AppShell title="Hospital Control Center" subtitle="Patient Administration & Clinical Operations">
      {/* 4 Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
        <Card className="glass-card-hover border-teal-500/20">
          <CardContent className="p-6 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Total Patients</p>
              <h2 className="text-3xl font-black text-white mt-1">{stats.total_patients}</h2>
            </div>
            <div className="h-12 w-12 rounded-xl bg-teal-500/10 border border-teal-500/30 flex items-center justify-center text-teal-400">
              <Users className="h-6 w-6" />
            </div>
          </CardContent>
        </Card>

        <Card className="glass-card-hover border-emerald-500/20">
          <CardContent className="p-6 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Added Today</p>
              <h2 className="text-3xl font-black text-emerald-400 mt-1">{stats.patients_today}</h2>
            </div>
            <div className="h-12 w-12 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <UserPlus className="h-6 w-6" />
            </div>
          </CardContent>
        </Card>

        <Card
          onClick={openMessagesModal}
          className="glass-card-hover border-indigo-500/20 cursor-pointer group"
        >
          <CardContent className="p-6 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider group-hover:text-indigo-300">Messages</p>
              <h2 className="text-lg font-bold text-indigo-400 mt-1 flex items-center gap-1.5">
                <span>Patient Inbox</span>
                <MessageSquare className="h-4 w-4" />
              </h2>
            </div>
            <div className="h-12 w-12 rounded-xl bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-center text-indigo-400 group-hover:bg-indigo-500/20">
              <MessageSquare className="h-6 w-6" />
            </div>
          </CardContent>
        </Card>

        <Card
          onClick={openViewAllModal}
          className="glass-card-hover border-cyan-500/20 cursor-pointer group"
        >
          <CardContent className="p-6 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider group-hover:text-cyan-300">Patient Directory</p>
              <h2 className="text-lg font-bold text-cyan-400 mt-1 flex items-center gap-1.5">
                <span>View All</span>
                <Users className="h-4 w-4" />
              </h2>
            </div>
            <div className="h-12 w-12 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400 group-hover:bg-cyan-500/20">
              <Users className="h-6 w-6" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Main Grid: Left (Appts + Search), Right (Add Patient) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="space-y-6">
          {/* Upcoming Appointments */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle>
                <Calendar className="h-5 w-5 text-teal-400" />
                <span>Upcoming Appointments</span>
              </CardTitle>
              <CardDescription>Scheduled consultations and follow-up visits</CardDescription>
            </CardHeader>
            <CardContent>
              {appointments.length === 0 ? (
                <p className="text-sm text-slate-500 py-4 text-center">No upcoming appointments scheduled.</p>
              ) : (
                <div className="space-y-3 max-h-[360px] overflow-y-auto pr-1">
                  {appointments.map((appt) => (
                    <div
                      key={appt.appt_id}
                      className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800/80 flex items-center justify-between gap-3 hover:border-slate-700 transition-colors"
                    >
                      <div className="space-y-1">
                        <div className="font-semibold text-white text-sm flex items-center gap-2">
                          <span>{appt.patient_name}</span>
                          <Badge variant="outline" className="text-[10px] py-0 font-mono">
                            {appt.time}
                          </Badge>
                        </div>
                        <div className="text-xs text-slate-400 flex items-center gap-2">
                          <span>{appt.date}</span>
                          {appt.doctor && <span>• Dr. {appt.doctor}</span>}
                        </div>
                        {appt.issue && (
                          <div className="text-xs text-slate-500 italic">Reason: {appt.issue}</div>
                        )}
                      </div>

                      <Button
                        variant="destructive"
                        size="sm"
                        onClick={() => handleDeleteAppt(appt.appt_id)}
                        className="h-8 px-2.5 text-xs shrink-0"
                      >
                        Cancel
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Search Patient */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle>
                <Search className="h-5 w-5 text-teal-400" />
                <span>Patient Search</span>
              </CardTitle>
              <CardDescription>Lookup records by Patient ID or Name</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex gap-2">
                <Input
                  type="text"
                  placeholder="Enter ID (e.g. 0001) or Name..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                />
                <Button variant="default" onClick={handleSearch} className="shrink-0">
                  <Search className="h-4 w-4" />
                  <span>Search</span>
                </Button>
              </div>

              {/* Search Result Container */}
              {searchResults && (
                <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-700/80 space-y-4 animate-in fade-in">
                  <div className="flex justify-between items-start">
                    <div>
                      <h4 className="text-base font-bold text-white flex items-center gap-2">
                        <span>{searchResults.name}</span>
                        <Badge variant="default" className="font-mono text-xs">
                          ID: {searchResults.id}
                        </Badge>
                      </h4>
                      <p className="text-xs text-slate-400 mt-1">
                        Age: {searchResults.age} • Phone: {searchResults.phone || 'N/A'}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1 border-t border-slate-800">
                    <Button size="sm" variant="default" onClick={() => openAddVisit(searchResults.id)}>
                      <PlusCircle className="h-3.5 w-3.5" />
                      <span>Add Visit</span>
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => openBookAppt(searchResults.id, searchResults.name)}>
                      <Calendar className="h-3.5 w-3.5" />
                      <span>Book Appt</span>
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => openPatientDetailsModal(searchResults.id)}>
                      <FileText className="h-3.5 w-3.5" />
                      <span>Details</span>
                    </Button>
                    <Button size="sm" variant="destructive" onClick={() => handleDeletePatient(searchResults.id)}>
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete</span>
                    </Button>
                  </div>

                  {/* Previous Visits */}
                  <div className="pt-2">
                    <h5 className="text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">
                      Medical Visit History
                    </h5>
                    {activeVisits.length === 0 ? (
                      <p className="text-xs text-slate-500">No recorded visits for this patient.</p>
                    ) : (
                      <div className="space-y-2.5 max-h-[220px] overflow-y-auto pr-1">
                        {activeVisits.map((v) => (
                          <div key={v.visit_id} className="p-3 rounded-lg bg-slate-950/70 border-l-2 border-teal-500 text-xs space-y-1">
                            <div className="flex justify-between font-medium text-slate-200">
                              <span>Date: {v.date}</span>
                              {v.doctor_name && <span className="text-slate-400">Dr. {v.doctor_name}</span>}
                            </div>
                            <div className="text-slate-300">
                              <strong className="text-teal-400">Diagnosis:</strong> {v.diagnosis}
                            </div>
                            {v.prescription && (
                              <div className="text-slate-400">
                                <strong>Rx:</strong> {v.prescription}
                              </div>
                            )}
                            {v.notes && <div className="text-slate-500 italic">Notes: {v.notes}</div>}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Add New Patient Form */}
        <div>
          <Card>
            <CardHeader className="pb-3">
              <CardTitle>
                <UserPlus className="h-5 w-5 text-emerald-400" />
                <span>Register New Patient</span>
              </CardTitle>
              <CardDescription>Enter patient demographic & preliminary diagnosis details</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleAddPatient} className="space-y-4">
                {addPatientSuccess && (
                  <div className="flex items-center gap-2 p-3 text-xs rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>{addPatientSuccess}</span>
                  </div>
                )}

                {addPatientError && (
                  <div className="flex items-center gap-2 p-3 text-xs rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400">
                    <AlertCircle className="h-4 w-4" />
                    <span>{addPatientError}</span>
                  </div>
                )}

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-300">Full Name *</label>
                  <Input
                    type="text"
                    placeholder="Patient Name"
                    value={newPatient.name}
                    onChange={(e) => setNewPatient({ ...newPatient, name: e.target.value })}
                    required
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-300">Age *</label>
                    <Input
                      type="number"
                      placeholder="Age"
                      value={newPatient.age}
                      onChange={(e) => setNewPatient({ ...newPatient, age: e.target.value })}
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-300">Phone</label>
                    <Input
                      type="tel"
                      placeholder="Phone number"
                      value={newPatient.phone}
                      onChange={(e) => setNewPatient({ ...newPatient, phone: e.target.value })}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-300">Residential Address</label>
                  <Textarea
                    placeholder="Full address..."
                    rows={2}
                    value={newPatient.address}
                    onChange={(e) => setNewPatient({ ...newPatient, address: e.target.value })}
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-300">Medical Problems / History *</label>
                  <Textarea
                    placeholder="Describe symptoms, medical history, known conditions..."
                    rows={4}
                    value={newPatient.problems}
                    onChange={(e) => setNewPatient({ ...newPatient, problems: e.target.value })}
                    required
                  />
                </div>

                <Button type="submit" variant="glow" className="w-full h-11">
                  <UserPlus className="h-4 w-4" />
                  <span>Register Patient</span>
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* --- MODAL 1: MESSAGES MODAL --- */}
      <Dialog open={messagesModalOpen} onOpenChange={setMessagesModalOpen}>
        <DialogHeader onClose={() => setMessagesModalOpen(false)}>
          <DialogTitle>
            <MessageSquare className="h-5 w-5 text-teal-400" />
            <span>Patient Telemetry Messages</span>
          </DialogTitle>
          <DialogDescription>Direct communications with patients</DialogDescription>
        </DialogHeader>
        <DialogContent className="p-0">
          <div className="grid grid-cols-1 md:grid-cols-3 h-[450px]">
            {/* Threads List */}
            <div className="border-r border-slate-800 bg-slate-950/60 p-3 space-y-2 overflow-y-auto">
              <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 px-2">Conversations</h4>
              {chatThreads.length === 0 ? (
                <p className="text-xs text-slate-500 p-2">No threads found.</p>
              ) : (
                chatThreads.map((t) => (
                  <div
                    key={t.patient_id}
                    onClick={() => loadChatMessages(t.patient_id, t.patient_name)}
                    className={`p-3 rounded-xl cursor-pointer transition-all ${
                      activeChatPatientId === t.patient_id
                        ? 'bg-teal-500/20 border border-teal-500/40 text-white'
                        : 'bg-slate-900/60 border border-slate-800/80 text-slate-300 hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex justify-between items-center">
                      <span className="font-semibold text-sm">{t.patient_name}</span>
                      {t.unread && <Badge variant="default" className="text-[9px]">NEW</Badge>}
                    </div>
                    <p className="text-xs text-slate-400 truncate mt-1">{t.last_message || 'No messages'}</p>
                  </div>
                ))
              )}
            </div>

            {/* Chat Messages Main Thread */}
            <div className="md:col-span-2 flex flex-col h-full bg-slate-900/40">
              <div className="p-3 border-b border-slate-800 font-semibold text-sm text-slate-200 bg-slate-900/80">
                {activeChatPatientName ? `Chatting with ${activeChatPatientName}` : 'Select a conversation thread'}
              </div>

              <div className="flex-1 p-4 overflow-y-auto space-y-3">
                {chatMessages.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-slate-500">
                    Select a patient thread to view history.
                  </div>
                ) : (
                  chatMessages.map((m, idx) => (
                    <div
                      key={m.msg_id || idx}
                      className={`max-w-[80%] p-3 rounded-2xl text-xs space-y-1 ${
                        m.sender === 'admin'
                          ? 'ml-auto bg-teal-600 text-white rounded-br-none'
                          : 'mr-auto bg-slate-800 text-slate-200 border border-slate-700/60 rounded-bl-none'
                      }`}
                    >
                      <p>{m.content}</p>
                      <span className="text-[10px] opacity-70 block text-right font-mono">{m.timestamp}</span>
                    </div>
                  ))
                )}
              </div>

              {/* Chat Input */}
              {activeChatPatientId && (
                <div className="p-3 border-t border-slate-800 flex gap-2 bg-slate-900/80">
                  <Input
                    type="text"
                    placeholder="Type response..."
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && sendChatMessage()}
                  />
                  <Button variant="default" onClick={sendChatMessage}>
                    <Send className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* --- MODAL 2: PATIENT DETAILS MODAL --- */}
      <Dialog open={patientInfoModalOpen} onOpenChange={setPatientInfoModalOpen}>
        <DialogHeader onClose={() => setPatientInfoModalOpen(false)}>
          <DialogTitle>
            <Stethoscope className="h-5 w-5 text-teal-400" />
            <span>Comprehensive Patient Dossier</span>
          </DialogTitle>
        </DialogHeader>
        <DialogContent>
          {selectedPatientDetails && (
            <div className="space-y-3 text-xs">
              <div className="flex justify-between py-2 border-b border-slate-800">
                <span className="text-slate-400 font-semibold">Patient ID:</span>
                <span className="font-mono text-teal-300 font-bold">{selectedPatientDetails.id}</span>
              </div>
              <div className="flex justify-between py-2 border-b border-slate-800">
                <span className="text-slate-400 font-semibold">Name:</span>
                <span className="text-white font-bold">{selectedPatientDetails.name}</span>
              </div>
              <div className="flex justify-between py-2 border-b border-slate-800">
                <span className="text-slate-400 font-semibold">Age:</span>
                <span className="text-slate-200">{selectedPatientDetails.age}</span>
              </div>
              <div className="flex justify-between py-2 border-b border-slate-800">
                <span className="text-slate-400 font-semibold">Phone:</span>
                <span className="text-slate-200">{selectedPatientDetails.phone || 'N/A'}</span>
              </div>
              <div className="flex justify-between py-2 border-b border-slate-800">
                <span className="text-slate-400 font-semibold">Address:</span>
                <span className="text-slate-200">{selectedPatientDetails.address || 'N/A'}</span>
              </div>
              <div className="py-2 border-b border-slate-800 space-y-1">
                <span className="text-slate-400 font-semibold block">Medical Problems / History:</span>
                <p className="text-slate-200 bg-slate-900/60 p-2.5 rounded-lg">{selectedPatientDetails.problems}</p>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-slate-400 font-semibold">Last Visit:</span>
                <span className="text-teal-400">{selectedPatientDetails.last_visit || 'N/A'}</span>
              </div>
            </div>
          )}
        </DialogContent>
        <DialogFooter>
          <Button variant="secondary" onClick={() => setPatientInfoModalOpen(false)}>
            Close
          </Button>
        </DialogFooter>
      </Dialog>

      {/* --- MODAL 3: VIEW ALL PATIENTS MODAL --- */}
      <Dialog open={viewAllModalOpen} onOpenChange={setViewAllModalOpen}>
        <DialogHeader onClose={() => setViewAllModalOpen(false)}>
          <DialogTitle>
            <Users className="h-5 w-5 text-cyan-400" />
            <span>Complete Patient Database</span>
          </DialogTitle>
          <DialogDescription>Overview of all registered patients in the system</DialogDescription>
        </DialogHeader>
        <DialogContent className="max-h-[60vh]">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>ID</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Phone</TableHead>
                <TableHead>Last Visit</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {allPatientsList.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="text-center text-slate-500">No records found.</TableCell>
                </TableRow>
              ) : (
                allPatientsList.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="font-mono text-teal-400 font-bold">{p.id}</TableCell>
                    <TableCell className="font-semibold text-white">{p.name}</TableCell>
                    <TableCell>{p.phone || 'N/A'}</TableCell>
                    <TableCell>{p.last_visit || 'N/A'}</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </DialogContent>
        <DialogFooter>
          <Button
            variant="default"
            onClick={() => window.location.href = '/download_csv'}
            className="flex items-center gap-1.5"
          >
            <Download className="h-4 w-4" />
            <span>Download CSV Database</span>
          </Button>
        </DialogFooter>
      </Dialog>

      {/* --- MODAL 4: ADD VISIT MODAL --- */}
      <Dialog open={addVisitModalOpen} onOpenChange={setAddVisitModalOpen}>
        <DialogHeader onClose={() => setAddVisitModalOpen(false)}>
          <DialogTitle>Record Clinical Visit</DialogTitle>
        </DialogHeader>
        <DialogContent className="space-y-3">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-300">Visit Date</label>
            <Input
              type="date"
              value={visitForm.date}
              onChange={(e) => setVisitForm({ ...visitForm, date: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-300">Diagnosis *</label>
            <Input
              type="text"
              placeholder="Primary diagnosis..."
              value={visitForm.diagnosis}
              onChange={(e) => setVisitForm({ ...visitForm, diagnosis: e.target.value })}
              required
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-300">Prescription (Rx)</label>
            <Textarea
              placeholder="Medications, dosage instructions..."
              value={visitForm.prescription}
              onChange={(e) => setVisitForm({ ...visitForm, prescription: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-300">Clinical Notes</label>
            <Textarea
              placeholder="Additional observation notes..."
              value={visitForm.notes}
              onChange={(e) => setVisitForm({ ...visitForm, notes: e.target.value })}
            />
          </div>
        </DialogContent>
        <DialogFooter>
          <Button variant="default" onClick={submitVisit}>
            Save Visit Record
          </Button>
        </DialogFooter>
      </Dialog>

      {/* --- MODAL 5: BOOK APPOINTMENT MODAL --- */}
      <Dialog open={bookApptModalOpen} onOpenChange={setBookApptModalOpen}>
        <DialogHeader onClose={() => setBookApptModalOpen(false)}>
          <DialogTitle>Schedule Appointment</DialogTitle>
        </DialogHeader>
        <DialogContent className="space-y-3">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-300">Patient</label>
            <Input type="text" value={apptForm.patient_name} disabled className="bg-slate-800 text-slate-400" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-300">Date *</label>
              <Input
                type="date"
                value={apptForm.date}
                onChange={(e) => setApptForm({ ...apptForm, date: e.target.value })}
                required
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-300">Time *</label>
              <Input
                type="time"
                value={apptForm.time}
                onChange={(e) => setApptForm({ ...apptForm, time: e.target.value })}
                required
              />
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-300">Attending Doctor</label>
            <Input
              type="text"
              placeholder="Doctor's name"
              value={apptForm.doctor}
              onChange={(e) => setApptForm({ ...apptForm, doctor: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-300">Issue / Reason</label>
            <Input
              type="text"
              placeholder="Reason for visit"
              value={apptForm.issue}
              onChange={(e) => setApptForm({ ...apptForm, issue: e.target.value })}
            />
          </div>
        </DialogContent>
        <DialogFooter>
          <Button variant="default" onClick={submitAppt}>
            Confirm Booking
          </Button>
        </DialogFooter>
      </Dialog>
    </AppShell>
  )
}
