import React, { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Search,
  Calendar,
  Clock,
  UserPlus,
  Users,
  Receipt,
  BellRing,
  BarChart3,
  Settings,
  Plus,
  LayoutDashboard,
  HeartPulse,
} from 'lucide-react'

export const CommandPalette: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false)
  const [query, setQuery] = useState('')
  const navigate = useNavigate()

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault()
        setIsOpen((prev) => !prev)
      } else if (e.key === 'Escape') {
        setIsOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  if (!isOpen) return null

  const actions = [
    { title: 'Dashboard', desc: 'Practice overview and daily stats', href: '/', icon: LayoutDashboard },
    { title: 'Book Appointment', desc: 'Schedule a new patient consultation', href: '/appointments?action=new', icon: Plus },
    { title: 'Appointments Calendar', desc: 'Day and week consultation schedule', href: '/appointments', icon: Calendar },
    { title: 'Walk-in Queue', desc: 'Issue tokens and manage waiting room', href: '/queue', icon: Clock },
    { title: 'Patients Directory', desc: 'Search patient records and history', href: '/patients', icon: Users },
    { title: 'Add New Patient', desc: 'Register a new patient record', href: '/patients?action=new', icon: UserPlus },
    { title: 'Billing & Invoices', desc: 'Manage invoices, payments, and receipts', href: '/billing', icon: Receipt },
    { title: 'Reminders Inbox', desc: 'Send appointment WhatsApp/SMS reminders', href: '/reminders', icon: BellRing },
    { title: 'Analytics & Reports', desc: 'Practice revenue and patient growth stats', href: '/analytics', icon: BarChart3 },
    { title: 'Settings', desc: 'Clinic settings, services and staff', href: '/settings', icon: Settings },
    { title: 'Patient Portal', desc: 'Switch to patient care portal view', href: '/portal/login', icon: HeartPulse },
  ]

  const filtered = actions.filter((a) =>
    a.title.toLowerCase().includes(query.toLowerCase()) ||
    a.desc.toLowerCase().includes(query.toLowerCase())
  )

  const handleSelect = (href: string) => {
    setIsOpen(false)
    setQuery('')
    navigate(href)
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-start justify-center pt-20 p-4">
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-xl w-full overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        <div className="p-3.5 border-b border-slate-100 flex items-center gap-2.5">
          <Search className="h-4 w-4 text-slate-400 shrink-0" />
          <input
            type="text"
            placeholder="Type a command or jump to screen... (Esc to close)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
            className="w-full bg-transparent border-none text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          <kbd className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-mono text-slate-500 border border-slate-200">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2 divide-y divide-slate-50">
          {filtered.length > 0 ? (
            filtered.map((item) => {
              const Icon = item.icon
              return (
                <button
                  key={item.title}
                  onClick={() => handleSelect(item.href)}
                  className="w-full text-left p-2.5 rounded-xl hover:bg-slate-50 flex items-center gap-3 transition-colors group cursor-pointer"
                >
                  <div className="h-8 w-8 rounded-lg bg-sky-50 group-hover:bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-slate-900 leading-tight">{item.title}</p>
                    <p className="text-[11px] text-slate-500 truncate leading-tight mt-0.5">{item.desc}</p>
                  </div>
                  <kbd className="hidden sm:inline-block text-[10px] text-slate-400">↵</kbd>
                </button>
              )
            })
          ) : (
            <p className="p-6 text-center text-xs text-slate-400">No matching commands found.</p>
          )}
        </div>

        <div className="p-2.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500 px-4">
          <span>Tip: Press <kbd className="font-mono bg-white px-1.5 py-0.5 rounded border border-slate-200">Ctrl + K</kbd> anywhere</span>
          <span>Navigation</span>
        </div>
      </div>
    </div>
  )
}

