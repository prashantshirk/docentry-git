import React, { useState, useEffect } from 'react'
import { AppShell } from '@/components/layout/AppShell'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { api } from '@/lib/api'
import { User, Calendar, MessageSquare, Send, Trash2, ShieldCheck, HeartPulse, Clock } from 'lucide-react'

export function PatientDashboard() {
  const [profile, setProfile] = useState(null)
  const [appointments, setAppointments] = useState([])
  const [messages, setMessages] = useState([])
  const [loading, setLoading] = useState(true)

  // Booking state
  const [bookDate, setBookDate] = useState('')
  const [bookTime, setBookTime] = useState('')
  const [bookDoctor, setBookDoctor] = useState('')
  const [bookIssue, setBookIssue] = useState('')

  // Chat input state
  const [chatMsg, setChatMsg] = useState('')

  useEffect(() => {
    loadData()
    const interval = setInterval(loadData, 15000)
    return () => clearInterval(interval)
  }, [])

  const loadData = async () => {
    try {
      const res = await api.getPatientData()
      if (res.success) {
        setProfile(res.profile || null)
        setAppointments(res.appointments || [])
        setMessages(res.messages || [])
      }
    } catch (e) {
      console.error('Failed to load patient portal data', e)
    } finally {
      setLoading(false)
    }
  }

  const handleBookAppointment = async (e) => {
    e.preventDefault()
    if (!bookDate || !bookTime) {
      alert('Please select Date and Time')
      return
    }

    const res = await api.patientBookAppointment({
      date: bookDate,
      time: bookTime,
      doctor: bookDoctor,
      issue: bookIssue
    })

    if (res.success) {
      alert('Appointment booked successfully!')
      setBookDate('')
      setBookTime('')
      setBookDoctor('')
      setBookIssue('')
      loadData()
    } else {
      alert(res.message || 'Failed to book appointment')
    }
  }

  const handleCancelAppointment = async (id) => {
    if (!window.confirm('Are you sure you want to cancel this appointment?')) return
    const res = await api.deleteAppointment(id)
    if (res.success) {
      loadData()
    } else {
      alert(res.message || 'Failed to cancel appointment')
    }
  }

  const handleSendMessage = async (e) => {
    e.preventDefault()
    if (!chatMsg.trim()) return

    const res = await api.patientSendMessage(chatMsg)
    if (res.success) {
      setChatMsg('')
      loadData()
    } else {
      alert(res.message || 'Failed to send message')
    }
  }

  return (
    <AppShell
      title="Patient Portal"
      subtitle={profile ? `Welcome, ${profile.name}` : 'Personal Health Dashboard'}
      userBadge="Patient Portal"
      onLogout={() => window.location.href = '/patient/logout'}
    >
      {loading ? (
        <div className="p-12 text-center text-slate-400 font-mono text-xs">
          FETCHING PATIENT TELEMETRY DATA...
        </div>
      ) : (
        <div className="space-y-6">
          {/* Top Section: Profile + Appointments */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* My Profile Card */}
            <Card className="lg:col-span-1">
              <CardHeader className="pb-3">
                <CardTitle className="text-white flex items-center gap-2">
                  <User className="h-5 w-5 text-teal-400" />
                  <span>My Profile</span>
                </CardTitle>
                <CardDescription>Personal health record details</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                {profile ? (
                  <>
                    <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 flex justify-between items-center">
                      <span className="text-slate-400 font-semibold">Patient Name:</span>
                      <span className="text-white font-bold text-sm">{profile.name}</span>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 flex justify-between items-center">
                      <span className="text-slate-400 font-semibold">Patient ID:</span>
                      <Badge variant="default" className="font-mono text-xs">{profile.id}</Badge>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800">
                        <span className="text-slate-400 font-semibold block text-[10px]">AGE</span>
                        <span className="text-white font-bold">{profile.age || 'N/A'}</span>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800">
                        <span className="text-slate-400 font-semibold block text-[10px]">PHONE</span>
                        <span className="text-white font-bold truncate block">{profile.phone || 'N/A'}</span>
                      </div>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 space-y-1">
                      <span className="text-slate-400 font-semibold block text-[10px] uppercase">Address</span>
                      <p className="text-slate-200">{profile.address || 'N/A'}</p>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 space-y-1">
                      <span className="text-slate-400 font-semibold block text-[10px] uppercase">Medical History</span>
                      <p className="text-slate-200">{profile.problems || 'None recorded'}</p>
                    </div>
                  </>
                ) : (
                  <p className="text-slate-500">Profile data unavailable.</p>
                )}
              </CardContent>
            </Card>

            {/* Appointments Section */}
            <Card className="lg:col-span-2">
              <CardHeader className="pb-3">
                <CardTitle className="text-white flex items-center gap-2">
                  <Calendar className="h-5 w-5 text-teal-400" />
                  <span>Appointments</span>
                </CardTitle>
                <CardDescription>Book new consultations or view upcoming schedule</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {/* Booking Form */}
                <form onSubmit={handleBookAppointment} className="p-4 rounded-xl bg-slate-900/70 border border-slate-800/80 space-y-3">
                  <h4 className="text-xs font-semibold text-teal-400 uppercase tracking-wider">Book New Consultation</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <Input
                      type="date"
                      value={bookDate}
                      onChange={(e) => setBookDate(e.target.value)}
                      required
                    />
                    <Input
                      type="time"
                      value={bookTime}
                      onChange={(e) => setBookTime(e.target.value)}
                      required
                    />
                    <Input
                      type="text"
                      placeholder="Doctor Name"
                      value={bookDoctor}
                      onChange={(e) => setBookDoctor(e.target.value)}
                    />
                    <Input
                      type="text"
                      placeholder="Reason / Issue"
                      value={bookIssue}
                      onChange={(e) => setBookIssue(e.target.value)}
                    />
                  </div>
                  <Button type="submit" variant="default" size="sm" className="w-full sm:w-auto">
                    <Calendar className="h-4 w-4" />
                    <span>Book Appointment</span>
                  </Button>
                </form>

                {/* Upcoming List */}
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Upcoming Visits</h4>
                  {appointments.length === 0 ? (
                    <p className="text-xs text-slate-500 py-3">No upcoming appointments.</p>
                  ) : (
                    <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
                      {appointments.map((a) => (
                        <div
                          key={a.appt_id}
                          className="p-3 rounded-xl bg-slate-900/90 border border-slate-800 flex justify-between items-center text-xs"
                        >
                          <div className="space-y-1">
                            <div className="font-semibold text-white flex items-center gap-2">
                              <span>{a.date} at {a.time}</span>
                              <Badge variant="outline" className="text-[9px]">{a.status || 'Scheduled'}</Badge>
                            </div>
                            <div className="text-slate-400">
                              <span>Doctor: {a.doctor || 'Not assigned'}</span>
                              {a.issue && <span className="ml-2">• Issue: {a.issue}</span>}
                            </div>
                          </div>
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={() => handleCancelAppointment(a.appt_id)}
                            className="h-7 text-[11px] px-2"
                          >
                            Cancel
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Bottom Section: Chat with Doctor/Admin */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-white flex items-center gap-2">
                <MessageSquare className="h-5 w-5 text-teal-400" />
                <span>Message Hospital Staff</span>
              </CardTitle>
              <CardDescription>Direct messaging line with attending medical team</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Chat Log */}
              <div className="h-[280px] p-4 rounded-xl bg-slate-950/70 border border-slate-800 overflow-y-auto space-y-3 flex flex-col">
                {messages.length === 0 ? (
                  <div className="m-auto text-center text-xs text-slate-500">
                    No messages yet. Send a message below to start a conversation.
                  </div>
                ) : (
                  messages.map((m, idx) => (
                    <div
                      key={m.msg_id || idx}
                      className={`max-w-[75%] p-3 rounded-2xl text-xs space-y-1 ${
                        m.sender === 'patient'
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
              <form onSubmit={handleSendMessage} className="flex gap-2">
                <Input
                  type="text"
                  placeholder="Type your message to the hospital staff..."
                  value={chatMsg}
                  onChange={(e) => setChatMsg(e.target.value)}
                />
                <Button type="submit" variant="glow" className="shrink-0">
                  <Send className="h-4 w-4" />
                  <span>Send</span>
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </AppShell>
  )
}
