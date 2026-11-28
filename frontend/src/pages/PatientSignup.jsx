import React, { useState } from 'react'
import { AuthLayout } from '@/components/layout/AuthLayout'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { Hash, Phone, Lock, AlertCircle, CheckCircle2, ShieldCheck } from 'lucide-react'

export function PatientSignup() {
  const [patientId, setPatientId] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setSuccess('')
    setLoading(true)

    try {
      const res = await api.patientSignup(patientId, phone, password)
      if (res.success) {
        setSuccess('Account activated successfully! Redirecting to login...')
        setTimeout(() => {
          window.location.href = '/patient/login'
        }, 2000)
      } else {
        setError(res.message || 'Verification failed')
      }
    } catch (err) {
      setError('Connection failure. Try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthLayout
      title="Activate Account"
      subtitle="Verify your patient credentials to establish a password"
      icon={ShieldCheck}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 p-3 text-xs rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 animate-in fade-in">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="flex items-center gap-2 p-3 text-xs rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 animate-in fade-in">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{success}</span>
          </div>
        )}

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
            Patient ID
          </label>
          <div className="relative">
            <Hash className="absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
            <Input
              type="text"
              placeholder="e.g. 0001"
              value={patientId}
              onChange={(e) => setPatientId(e.target.value)}
              className="pl-10 font-mono"
              required
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
            Registered Phone Number
          </label>
          <div className="relative">
            <Phone className="absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
            <Input
              type="tel"
              placeholder="Enter phone number"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="pl-10"
              required
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
            Set Password
          </label>
          <div className="relative">
            <Lock className="absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
            <Input
              type="password"
              placeholder="Create password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="pl-10"
              required
            />
          </div>
        </div>

        <Button
          type="submit"
          disabled={loading}
          className="w-full h-11 text-sm font-semibold"
          variant="glow"
        >
          {loading ? 'Activating...' : 'Activate Portal Account'}
        </Button>
      </form>

      <div className="text-center pt-2">
        <a href="/patient/login" className="text-xs text-slate-400 hover:text-white">
          ← Back to Patient Login
        </a>
      </div>
    </AuthLayout>
  )
}
