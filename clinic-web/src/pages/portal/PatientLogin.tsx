import React, { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  Mail,
  KeyRound,
  ArrowRight,
  Eye,
  EyeOff,
  CalendarPlus,
  FileText,
  Receipt,
  Stethoscope,
} from 'lucide-react'
import { apiClient, patientTokenStorage } from '@/lib/api'
import { clinicConfig, loadClinicBranding } from '@/config/clinic'
import { ClinicBrandLogo } from '@/components/ClinicBrandLogo'
import { ThemeToggle } from '@/components/ThemeToggle'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

interface PatientAuthResponse {
  access_token: string
  token: string
  patient: {
    id: string
    name: string
  }
}

export const PatientLogin: React.FC = () => {
  const navigate = useNavigate()
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [clinicName, setClinicName] = useState(clinicConfig.clinicName)
  const [tagline, setTagline] = useState(clinicConfig.tagline)

  useEffect(() => {
    loadClinicBranding().then((cfg) => {
      setClinicName(cfg.clinicName)
      setTagline(cfg.tagline)
    })
  }, [])

  const loginMutation = useMutation({
    mutationFn: (payload: { identifier: string; password: string }) =>
      apiClient<PatientAuthResponse>('/api/clinic/portal/auth', {
        method: 'POST',
        body: JSON.stringify(payload),
        skipAuth: true,
      }),
    onSuccess: (res) => {
      const tok = res.access_token || res.token
      if (!tok) {
        toast.error('Server did not return a valid session token')
        return
      }
      patientTokenStorage.setAccess(tok)
      toast.success(`Welcome back, ${res.patient?.name || 'Patient'}`)
      navigate('/portal', { replace: true })
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Invalid Patient ID, email, or password')
    },
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!identifier.trim() || !password) {
      toast.error('Enter your Patient ID (or Email) and password')
      return
    }
    loginMutation.mutate({
      identifier: identifier.trim(),
      password,
    })
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      {/* Minimal Top Bar */}
      <header className="w-full border-b border-border bg-background/95 backdrop-blur">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <ClinicBrandLogo size="sm" />
            <span className="font-bold text-base tracking-tight truncate">{clinicName}</span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <ThemeToggle />
            <Link
              to="/login"
              className="text-xs font-medium text-muted-foreground hover:text-foreground px-3 py-2 rounded-lg transition-colors"
            >
              Staff Login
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

      {/* Main 2-Column Content */}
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
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight leading-snug">
                  Your Patient Health Portal
                </h1>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {tagline ||
                    'Access your confirmed appointments, digital prescriptions, itemized receipts, and direct clinic messages in one place.'}
                </p>
              </div>

              {clinicConfig.portalFeatures.show_public_booking && (
                <div>
                  <Link
                    to="/book"
                    className="inline-flex items-center justify-center px-4 py-2.5 rounded-md border border-foreground/30 bg-background hover:bg-muted text-sm font-semibold transition-colors"
                  >
                    Need an Appointment? Book Online
                  </Link>
                </div>
              )}
            </div>
          </div>

          {/* Right Patient Auth Card */}
          <div className="lg:col-span-6 max-w-md w-full mx-auto">
            <div className="text-center lg:text-left mb-5">
              <h2 className="text-xl font-bold tracking-tight">Patient Sign In</h2>
              <p className="text-xs text-muted-foreground mt-1">
                Use your assigned Patient ID (e.g. PFH-101) or email, plus the portal password from your approval email.
              </p>
            </div>

            <div className="bg-card border border-border rounded-2xl p-6 sm:p-7 shadow-sm space-y-5">
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="text-xs font-semibold mb-1.5 block">Patient ID or Email *</label>
                  <div className="relative">
                    <Mail className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="PFH-101 or patient@example.com"
                      className="pl-9"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold mb-1.5 block">Portal Password *</label>
                  <div className="relative">
                    <KeyRound className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your portal password"
                      className="pl-9 pr-10"
                      required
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

                <Button type="submit" className="w-full" disabled={loginMutation.isPending}>
                  {loginMutation.isPending ? 'Signing In...' : 'Sign In to My Records'}
                  <ArrowRight className="h-4 w-4 ml-1.5" />
                </Button>
              </form>

              <p className="text-center text-xs text-muted-foreground">
                Are you clinic staff?{' '}
                <Link to="/login" className="text-primary font-semibold hover:underline">
                  Switch to Staff Login
                </Link>
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}
