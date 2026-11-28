import React, { useEffect, useState } from 'react'
import {
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  Database,
  FileText,
  Lock,
  MessageSquare,
  Moon,
  Receipt,
  ShieldCheck,
  Stethoscope,
  Sun,
  Users,
  X,
} from 'lucide-react'

const FEATURES = [
  {
    icon: Database,
    title: 'Physical Per-Clinic Database Isolation',
    description:
      'Every clinic runs on its own dedicated SQLite WAL database file. Patient records, billing, and prescriptions are never co-mingled across tenants.',
  },
  {
    icon: CalendarCheck,
    title: 'OPD Scheduling & Approval Workflow',
    description:
      'Patients request slots online by doctor availability. Front-desk approves bookings in one click and automatically emails persistent portal credentials.',
  },
  {
    icon: Stethoscope,
    title: 'Doctor Consultation & Digital Rx',
    description:
      'Smart medicine autocomplete, vitals, clinical notes, and clean print-ready digital prescriptions accessible only to verified doctors.',
  },
  {
    icon: MessageSquare,
    title: 'Role-Isolated Patient Messaging',
    description:
      'Two dedicated patient chat channels: clinical Ask-a-Doctor threads invisible to staff, and front-desk managerial threads isolated from doctors.',
  },
  {
    icon: Users,
    title: 'Granular Staff & Doctor Permissions',
    description:
      'Onboard multiple doctors with custom OPD hours and restrict front-desk staff from accessing prescriptions or private doctor consultations.',
  },
  {
    icon: Receipt,
    title: 'Patient-ID Billing & Instant Receipts',
    description:
      'Generate itemized invoices from a Patient ID in seconds, track settlements, monitor revenue trajectories, and print clean receipts.',
  },
]

const SECURITY_PILLARS = [
  'Dedicated isolated database per clinic — zero cross-tenant leakage',
  'White-label domain, clinic logo, and brand color deployment',
  'Automated transactional emails for approvals & portal access',
  'DPDP-ready patient data export & complete audit logging',
]

function DocEntryLogo({ size = 'md' }: { size?: 'sm' | 'md' }) {
  const dim = size === 'sm' ? 'h-8 w-8' : 'h-9 w-9'
  const text = size === 'sm' ? 'text-base' : 'text-lg'
  return (
    <span className="inline-flex items-center gap-2.5">
      <img
        src="/docentry-logo.png"
        alt="DocEntry"
        className={`${dim} object-contain shrink-0`}
      />
      <span className={`${text} font-extrabold tracking-tight text-[#1D1B1A] dark:text-[#FDFBF7]`}>
        Doc<span className="text-[#FF4F00]">Entry</span>
      </span>
    </span>
  )
}

export default function App() {
  const [isDark, setIsDark] = useState(() => document.documentElement.classList.contains('dark'))
  const [salesOpen, setSalesOpen] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [form, setForm] = useState({
    name: '',
    clinic: '',
    email: '',
    phone: '',
    doctors: '1–3 Doctors',
    notes: '',
  })

  useEffect(() => {
    const sync = () => setIsDark(document.documentElement.classList.contains('dark'))
    window.addEventListener('theme-updated', sync)
    return () => window.removeEventListener('theme-updated', sync)
  }, [])

  const toggleTheme = () => {
    const next = !isDark
    localStorage.setItem('theme', next ? 'dark' : 'light')
    document.documentElement.classList.toggle('dark', next)
    setIsDark(next)
  }

  const openSalesModal = () => {
    setSubmitted(false)
    setSalesOpen(true)
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitted(true)
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#FFFBF5] text-[#1D1B1A] dark:bg-[#140E0E] dark:text-[#FDFBF7] transition-colors">
      {/* Top Navigation */}
      <header className="sticky top-0 z-40 bg-[#FFFBF5]/95 dark:bg-[#140E0E]/95 backdrop-blur border-b border-[#E7E2DA] dark:border-[#2E2424]">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <a href="#top" aria-label="DocEntry Home">
            <DocEntryLogo />
          </a>

          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-8 text-sm font-medium text-[#5C5752] dark:text-[#B5ABA3]"
          >
            <a href="#features" className="hover:text-[#1D1B1A] dark:hover:text-white transition-colors">
              Platform
            </a>
            <a href="#workflow" className="hover:text-[#1D1B1A] dark:hover:text-white transition-colors">
              Clinical Workflow
            </a>
            <a href="#isolation" className="hover:text-[#1D1B1A] dark:hover:text-white transition-colors">
              Security &amp; Isolation
            </a>
            <a
              href="https://github.com/prashantshirk/docentry-git"
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#1D1B1A] dark:hover:text-white transition-colors"
            >
              GitHub
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E2DA] dark:border-[#2E2424] bg-white dark:bg-[#1D1616] hover:bg-[#F5EFE6] dark:hover:bg-[#2A2020] px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer"
            >
              {isDark ? <Sun className="h-3.5 w-3.5 text-amber-400" /> : <Moon className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{isDark ? 'Light' : 'Dark'}</span>
            </button>

            <button
              type="button"
              onClick={openSalesModal}
              className="inline-flex items-center gap-2 rounded-lg bg-[#FF4F00] hover:bg-[#E04500] text-white text-sm font-semibold px-4 py-2.5 transition-colors cursor-pointer"
            >
              Contact Sales
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Section */}
        <section className="max-w-6xl mx-auto px-6 pt-16 pb-20 md:pt-24 md:pb-28">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-7 space-y-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#E7E2DA] dark:border-[#2E2424] bg-[#F5EFE6] dark:bg-[#1E1717] px-3.5 py-1.5 text-xs font-semibold">
                <ShieldCheck className="h-3.5 w-3.5 text-[#FF4F00]" />
                Isolated Clinic OS &amp; Patient Portal
              </div>

              <h1 className="text-4xl sm:text-5xl lg:text-[54px] font-extrabold leading-[1.08] tracking-tight">
                Run your entire clinic on one clean, isolated operating system.
              </h1>

              <p className="text-lg text-[#5C5752] dark:text-[#B5ABA3] leading-relaxed max-w-2xl">
                DocEntry unifies OPD appointment approvals, doctor consultations, digital prescriptions, billing, and a
                white-label patient portal — built with strict database isolation for every clinic.
              </p>

              <div className="pt-2 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={openSalesModal}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#FF4F00] hover:bg-[#E04500] text-white text-base font-semibold px-6 py-3.5 transition-colors cursor-pointer shadow-sm"
                >
                  Contact Sales
                  <ArrowRight className="h-4 w-4" />
                </button>
                <span className="text-sm text-[#5C5752] dark:text-[#B5ABA3]">
                  Dedicated onboarding, custom branding, and zero shared patient tables.
                </span>
              </div>
            </div>

            {/* Clean Editorial Product Preview Card */}
            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-[#E7E2DA] dark:border-[#2E2424] bg-white dark:bg-[#1C1515] p-6 shadow-sm space-y-5">
                <div className="flex items-center justify-between border-b border-[#F0EBE3] dark:border-[#2E2424] pb-4">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#FF4F00]">
                      Clinic Control Plane
                    </p>
                    <p className="text-base font-bold mt-0.5">Prashant Family Healthcare</p>
                  </div>
                  <span className="rounded-md bg-[#F5EFE6] dark:bg-[#2A2020] px-2.5 py-1 text-xs font-semibold">
                    Dedicated DB
                  </span>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between rounded-xl border border-[#E7E2DA] dark:border-[#2E2424] bg-[#FFFBF5] dark:bg-[#140E0E] p-3.5">
                    <div className="flex items-center gap-3">
                      <CalendarCheck className="h-4 w-4 text-[#FF4F00]" />
                      <div>
                        <p className="text-sm font-semibold">OPD Queue &amp; Approvals</p>
                        <p className="text-xs text-[#5C5752] dark:text-[#B5ABA3]">
                          Auto-issues Patient ID &amp; portal password
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">Live</span>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-[#E7E2DA] dark:border-[#2E2424] bg-[#FFFBF5] dark:bg-[#140E0E] p-3.5">
                    <div className="flex items-center gap-3">
                      <FileText className="h-4 w-4 text-[#FF4F00]" />
                      <div>
                        <p className="text-sm font-semibold">Doctor Rx Workspace</p>
                        <p className="text-xs text-[#5C5752] dark:text-[#B5ABA3]">
                          Medicine autocomplete &amp; role protection
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-semibold">Doctor Only</span>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-[#E7E2DA] dark:border-[#2E2424] bg-[#FFFBF5] dark:bg-[#140E0E] p-3.5">
                    <div className="flex items-center gap-3">
                      <MessageSquare className="h-4 w-4 text-[#FF4F00]" />
                      <div>
                        <p className="text-sm font-semibold">Dual Patient Messaging</p>
                        <p className="text-xs text-[#5C5752] dark:text-[#B5ABA3]">
                          Separate Clinical &amp; Reception channels
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-semibold">Isolated</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Feature Grid */}
        <section id="features" className="bg-white dark:bg-[#1A1313] border-y border-[#E7E2DA] dark:border-[#2E2424] py-20">
          <div className="max-w-6xl mx-auto px-6">
            <div className="max-w-2xl mb-12 space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#FF4F00]">
                Built for Modern Medical Practices
              </p>
              <h2 className="text-3xl sm:text-4xl font-bold">
                Everything your doctors, front desk, and patients need.
              </h2>
              <p className="text-[#5C5752] dark:text-[#B5ABA3]">
                Designed to eliminate fragmented spreadsheets, WhatsApp clutter, and risky shared multi-tenant
                databases.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {FEATURES.map((feat) => {
                const Icon = feat.icon
                return (
                  <article
                    key={feat.title}
                    className="rounded-xl border border-[#E7E2DA] dark:border-[#2E2424] bg-[#FFFBF5] dark:bg-[#140E0E] p-6 space-y-3 hover:border-[#D5CEC3] dark:hover:border-[#433636] transition-colors"
                  >
                    <div className="h-10 w-10 rounded-lg bg-[#FF4F00]/10 text-[#FF4F00] flex items-center justify-center">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="text-lg font-bold">{feat.title}</h3>
                    <p className="text-sm text-[#5C5752] dark:text-[#B5ABA3] leading-relaxed">{feat.description}</p>
                  </article>
                )
              })}
            </div>
          </div>
        </section>

        {/* Clinical Workflow Section */}
        <section id="workflow" className="max-w-6xl mx-auto px-6 py-20">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
            <div className="space-y-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#FF4F00]">
                End-to-End Patient Journey
              </p>
              <h2 className="text-3xl sm:text-4xl font-bold">
                From online booking to digital prescription in minutes.
              </h2>
              <p className="text-[#5C5752] dark:text-[#B5ABA3] leading-relaxed">
                New patients register once and receive a structured Patient ID (e.g.,{' '}
                <code className="text-xs bg-[#F5EFE6] dark:bg-[#241B1B] px-1.5 py-0.5 rounded">PFH-101</code>).
                Returning visits, appointments, invoices, and portal logins stay permanently linked.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={openSalesModal}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#FF4F00] hover:bg-[#E04500] text-white text-sm font-semibold px-5 py-3 transition-colors cursor-pointer"
                >
                  Contact Sales
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="space-y-4">
              {[
                {
                  step: '01',
                  title: 'Online Booking & Reception Approval',
                  desc: 'Patients choose their doctor and preferred slot. Clinic staff approve and automatically trigger portal credentials via email.',
                },
                {
                  step: '02',
                  title: 'Doctor Consultation & Prescriptions',
                  desc: 'Doctors record vitals, diagnosis, and medications with instant medicine autocomplete — hidden from non-clinical staff.',
                },
                {
                  step: '03',
                  title: 'Role-Isolated Follow-Up & Billing',
                  desc: 'Patients message doctors for clinical advice, message staff for scheduling or bills, and download prescriptions anytime.',
                },
              ].map((item) => (
                <div
                  key={item.step}
                  className="flex gap-4 rounded-xl border border-[#E7E2DA] dark:border-[#2E2424] bg-white dark:bg-[#1C1515] p-5"
                >
                  <span className="text-sm font-bold text-[#FF4F00] shrink-0 pt-0.5">{item.step}</span>
                  <div>
                    <h3 className="text-base font-bold">{item.title}</h3>
                    <p className="text-sm text-[#5C5752] dark:text-[#B5ABA3] mt-1">{item.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Security & Isolation Banner */}
        <section id="isolation" className="bg-[#1D1B1A] dark:bg-[#0D0909] text-white py-20 border-y border-transparent dark:border-[#2E2424]">
          <div className="max-w-6xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-7 space-y-5">
              <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-[#FF7A45]">
                <Lock className="h-3.5 w-3.5" />
                Zero-Trust Multi-Clinic Architecture
              </div>
              <h2 className="text-3xl sm:text-4xl font-bold">
                Your clinic’s medical data stays strictly yours.
              </h2>
              <p className="text-white/75 leading-relaxed max-w-xl">
                Every onboarded practice is provisioned with an isolated database file, custom allowed origins, and
                brand-matched portals deployed on your own domain.
              </p>
              <ul className="space-y-2.5 pt-1">
                {SECURITY_PILLARS.map((pillar) => (
                  <li key={pillar} className="flex items-start gap-2.5 text-sm text-white/90">
                    <CheckCircle2 className="h-4 w-4 text-[#FF4F00] shrink-0 mt-0.5" />
                    <span>{pillar}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="lg:col-span-5 rounded-2xl border border-white/15 bg-white/5 p-8 space-y-5">
              <h3 className="text-2xl font-bold">Ready to deploy DocEntry for your clinic?</h3>
              <p className="text-sm text-white/75 leading-relaxed">
                Speak with our onboarding team for a live walkthrough, custom branding setup, and dedicated clinic
                provisioning.
              </p>
              <button
                type="button"
                onClick={openSalesModal}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#FF4F00] hover:bg-[#E04500] text-white text-base font-semibold px-6 py-3.5 transition-colors cursor-pointer"
              >
                Contact Sales
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[#E7E2DA] dark:border-[#2E2424] bg-[#FFFBF5] dark:bg-[#140E0E] py-10">
        <div className="max-w-6xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-wrap justify-center sm:justify-start">
            <DocEntryLogo size="sm" />
            <span className="text-xs text-[#5C5752] dark:text-[#B5ABA3]">
              &bull; Isolated Clinic Operating System &amp; Patient CRM
            </span>
          </div>

          <div className="flex items-center gap-4">
            <a
              href="https://github.com/prashantshirk/docentry-git"
              target="_blank"
              rel="noreferrer"
              className="text-sm font-medium text-[#5C5752] dark:text-[#B5ABA3] hover:text-[#1D1B1A] dark:hover:text-white transition-colors"
            >
              GitHub
            </a>
            <button
              type="button"
              onClick={openSalesModal}
              className="inline-flex items-center gap-2 rounded-lg border border-[#1D1B1A] dark:border-[#FDFBF7] hover:bg-[#1D1B1A] hover:text-white dark:hover:bg-[#FDFBF7] dark:hover:text-[#140E0E] text-sm font-semibold px-4 py-2 transition-colors cursor-pointer"
            >
              Contact Sales
            </button>
          </div>
        </div>
      </footer>

      {/* Contact Sales Modal */}
      {salesOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="contact-sales-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#1C1515] border border-[#E7E2DA] dark:border-[#2E2424] p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="contact-sales-title" className="text-xl font-bold">
                  Contact Sales
                </h2>
                <p className="text-xs text-[#5C5752] dark:text-[#B5ABA3] mt-0.5">
                  Tell us about your clinic and we will set up a dedicated demo.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSalesOpen(false)}
                className="p-1.5 rounded-md hover:bg-[#F5EFE6] dark:hover:bg-[#2A2020] text-[#5C5752] dark:text-[#B5ABA3] cursor-pointer"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {submitted ? (
              <div className="rounded-xl bg-[#FFFBF5] dark:bg-[#140E0E] border border-[#E7E2DA] dark:border-[#2E2424] p-5 text-center space-y-3">
                <CheckCircle2 className="h-8 w-8 text-emerald-600 mx-auto" />
                <h3 className="text-base font-bold">Request Received</h3>
                <p className="text-xs text-[#5C5752] dark:text-[#B5ABA3]">
                  Thank you, <span className="font-semibold text-[#1D1B1A] dark:text-white">{form.name}</span>. Our
                  onboarding team will reach out to{' '}
                  <span className="font-semibold text-[#1D1B1A] dark:text-white">{form.email}</span> shortly to
                  provision <span className="font-semibold text-[#1D1B1A] dark:text-white">{form.clinic}</span>.
                </p>
                <a
                  href={`mailto:sales@docentry.in?subject=${encodeURIComponent(
                    `DocEntry Sales Inquiry — ${form.clinic}`,
                  )}&body=${encodeURIComponent(
                    `Name: ${form.name}\nClinic: ${form.clinic}\nPhone: ${form.phone}\nDoctors: ${form.doctors}\nNotes: ${form.notes}`,
                  )}`}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#FF4F00] hover:bg-[#E04500] text-white text-sm font-semibold px-4 py-2.5 w-full transition-colors"
                >
                  Contact Sales via Email
                </a>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Your Name *</label>
                  <input
                    required
                    type="text"
                    placeholder="Dr. Prashant Sharma"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full h-10 px-3 rounded-lg border border-[#E7E2DA] dark:border-[#2E2424] bg-transparent text-sm focus:outline-none focus:border-[#FF4F00]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Clinic / Hospital Name *</label>
                  <input
                    required
                    type="text"
                    placeholder="Apex Family Healthcare"
                    value={form.clinic}
                    onChange={(e) => setForm({ ...form, clinic: e.target.value })}
                    className="w-full h-10 px-3 rounded-lg border border-[#E7E2DA] dark:border-[#2E2424] bg-transparent text-sm focus:outline-none focus:border-[#FF4F00]"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Work Email *</label>
                    <input
                      required
                      type="email"
                      placeholder="doctor@clinic.com"
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      className="w-full h-10 px-3 rounded-lg border border-[#E7E2DA] dark:border-[#2E2424] bg-transparent text-sm focus:outline-none focus:border-[#FF4F00]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Phone *</label>
                    <input
                      required
                      type="tel"
                      placeholder="+91 98765 43210"
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      className="w-full h-10 px-3 rounded-lg border border-[#E7E2DA] dark:border-[#2E2424] bg-transparent text-sm focus:outline-none focus:border-[#FF4F00]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Practice Size</label>
                  <select
                    value={form.doctors}
                    onChange={(e) => setForm({ ...form, doctors: e.target.value })}
                    className="w-full h-10 px-3 rounded-lg border border-[#E7E2DA] dark:border-[#2E2424] text-sm bg-white dark:bg-[#1C1515] focus:outline-none focus:border-[#FF4F00]"
                  >
                    <option value="1–3 Doctors">1–3 Doctors</option>
                    <option value="4–10 Doctors">4–10 Doctors</option>
                    <option value="10+ Doctors / Multi-Branch">10+ Doctors / Multi-Branch</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Requirements (Optional)</label>
                  <textarea
                    rows={2}
                    placeholder="Custom domain, multi-doctor OPD, patient portal..."
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    className="w-full p-3 rounded-lg border border-[#E7E2DA] dark:border-[#2E2424] bg-transparent text-sm focus:outline-none focus:border-[#FF4F00]"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#FF4F00] hover:bg-[#E04500] text-white text-sm font-semibold px-4 py-3 transition-colors cursor-pointer"
                >
                  Contact Sales
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
