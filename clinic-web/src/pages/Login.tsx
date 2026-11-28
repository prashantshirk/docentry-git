import React, { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { apiClient, patientTokenStorage, tokenStorage } from '../lib/api'
import { clinicConfig, loadClinicBranding } from '../config/clinic'
import { ClinicBrandLogo } from '../components/ClinicBrandLogo'
import { ThemeToggle } from '../components/ThemeToggle'
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  Loader2,
  AlertCircle,
  CalendarPlus,
  UserCheck,
  Stethoscope,
  ShieldCheck,
} from 'lucide-react'

interface LoginResponse {
  access_token: string
  user: {
    id: string
    name: string
    email: string
    role: string
  }
}

interface PatientAuthResponse {
  access_token: string
  token?: string
  patient: {
    id: string
    name: string
  }
}

export const Login: React.FC = () => {
  const navigate = useNavigate()
  const [loginMode, setLoginMode] = useState<'staff' | 'patient'>('staff')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [rememberMe, setRememberMe] = useState(true)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [clinicName, setClinicName] = useState(clinicConfig.clinicName)
  const [tagline, setTagline] = useState(clinicConfig.tagline)

  useEffect(() => {
    loadClinicBranding().then((cfg) => {
      setClinicName(cfg.clinicName)
      setTagline(cfg.tagline)
    })
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)

    try {
      if (loginMode === 'staff') {
        const res = await apiClient<LoginResponse>('/api/clinic/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email: email.trim(), password }),
          skipAuth: true,
        })
        tokenStorage.setAccess(res.access_token)
        tokenStorage.setUser(res.user)
        navigate('/', { replace: true })
      } else {
        const res = await apiClient<PatientAuthResponse>('/api/clinic/portal/auth', {
          method: 'POST',
          body: JSON.stringify({ identifier: email.trim(), password }),
          skipAuth: true,
        })
        const tok = res.access_token || res.token || ''
        if (!tok) throw new Error('Server did not return a valid patient session token')
        patientTokenStorage.setAccess(tok)
        navigate('/portal', { replace: true })
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Invalid credentials or server error.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      {/* Minimal Zapier-Style Top Navigation */}
      <header className="w-full border-b border-border bg-background/95 backdrop-blur">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <ClinicBrandLogo size="sm" />
            <span className="font-bold text-base tracking-tight truncate">{clinicName}</span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <ThemeToggle />
            <Link
              to="/portal/login"
              className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground px-3 py-2 rounded-lg transition-colors"
            >
              <UserCheck className="h-3.5 w-3.5" />
              Patient Portal
            </Link>
            {clinicConfig.portalFeatures.show_public_booking && (
              <Link
                to="/book"
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 transition-colors"
              >
                <CalendarPlus className="h-3.5 w-3.5" />
                Book Appointment
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Main Two-Column Auth Area */}
      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 py-10">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Left Warm Editorial Panel */}
          <div className="lg:col-span-6">
            <div className="bg-secondary border border-border rounded-lg p-8 sm:p-10 space-y-6">
              <div className="flex items-center gap-3">
                <ClinicBrandLogo size="md" />
                <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                  {clinicName}
                </span>
              </div>

              <div className="space-y-3">
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground leading-snug">
                  Streamline care across your entire practice
                </h1>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {tagline ||
                    'Unified clinical workstation for doctors, reception staff, queue tokens, prescriptions, and patient records.'}
                </p>
              </div>

              {clinicConfig.portalFeatures.show_public_booking && (
                <div className="pt-1">
                  <Link
                    to="/book"
                    className="inline-flex items-center justify-center px-4 py-2.5 rounded-md border border-foreground/30 bg-background hover:bg-muted text-sm font-semibold transition-colors"
                  >
                    Book Online Appointment
                  </Link>
                </div>
              )}
            </div>
          </div>

          {/* Right Auth Form Card */}
          <div className="lg:col-span-6 max-w-md w-full mx-auto">
            <div className="text-center lg:text-left mb-5">
              <h2 className="text-xl font-bold tracking-tight">Log in to your workspace</h2>
              <p className="text-xs text-muted-foreground mt-1">
                Sign in as clinic staff or switch to Patient Portal access.
              </p>
            </div>

            <div className="bg-card border border-border rounded-2xl p-6 sm:p-7 shadow-sm space-y-5">
              {/* Mode Switcher */}
              <div className="grid grid-cols-2 gap-1.5 bg-secondary p-1 rounded-xl border border-border">
                <button
                  type="button"
                  onClick={() => {
                    setLoginMode('staff')
                    setError(null)
                    setEmail('')
                    setPassword('')
                  }}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold transition-all ${
                    loginMode === 'staff'
                      ? 'bg-background text-foreground shadow-sm border border-border'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Staff &amp; Doctors
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLoginMode('patient')
                    setError(null)
                    setEmail('')
                    setPassword('')
                  }}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold transition-all ${
                    loginMode === 'patient'
                      ? 'bg-background text-foreground shadow-sm border border-border'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Patient Portal
                </button>
              </div>

              {error && (
                <div className="flex items-start gap-2.5 p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label htmlFor="login-identifier" className="block text-xs font-semibold mb-1.5">
                    {loginMode === 'staff' ? 'Work email *' : 'Patient ID or Email *'}
                  </label>
                  <div className="relative">
                    <Mail className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="login-identifier"
                      type={loginMode === 'staff' ? 'email' : 'text'}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      placeholder={
                        loginMode === 'staff' ? 'doctor@clinic.com' : 'PFH-101 or patient@example.com'
                      }
                      className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="login-password" className="block text-xs font-semibold mb-1.5">
                    Password *
                  </label>
                  <div className="relative">
                    <Lock className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      placeholder="Enter your password"
                      className="w-full pl-9 pr-10 py-2.5 rounded-lg border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <label className="flex items-center gap-2 text-muted-foreground cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="rounded border-input accent-primary"
                    />
                    Keep me signed in
                  </label>
                  {loginMode === 'patient' && (
                    <span className="text-muted-foreground">Password sent via email</span>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 font-semibold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Signing in...
                    </>
                  ) : (
                    'Continue'
                  )}
                </button>
              </form>

              <p className="text-center text-xs text-muted-foreground pt-1">
                New patient?{' '}
                <Link to="/book" className="text-primary font-semibold hover:underline">
                  Book an appointment online
                </Link>
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}
