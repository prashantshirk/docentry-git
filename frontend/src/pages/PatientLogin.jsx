import React, { useState } from 'react'
import { AuthLayout } from '@/components/layout/AuthLayout'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { Hash, Lock, AlertCircle, UserPlus, HeartHandshake } from 'lucide-react'

export function PatientLogin() {
  const [patientId, setPatientId] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      const res = await api.patientLogin(patientId, password)
      if (res.success) {
        window.location.href = '/patient/dashboard'
      } else {
        setError(res.message || 'Invalid Patient ID or Password')
      }
    } catch (err) {
      setError('Connection failed. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthLayout
      title="Patient Health Portal"
      subtitle="Access Personal Records & Communication"
      icon={HeartHandshake}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 p-3 text-xs rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 animate-in fade-in">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
            Patient ID Number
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
            Password
          </label>
          <div className="relative">
            <Lock className="absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
            <Input
              type="password"
              placeholder="••••••••"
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
          {loading ? 'Authenticating...' : 'Access Patient Portal'}
        </Button>
      </form>

      <div className="text-center pt-2 space-y-2">
        <a
          href="/patient/signup"
          className="inline-flex items-center gap-1.5 text-xs text-teal-400 hover:text-teal-300 font-semibold transition-colors"
        >
          <UserPlus className="h-3.5 w-3.5" />
          <span>First time here? Activate Account</span>
        </a>
        <div>
          <a href="/login" className="text-xs text-slate-500 hover:text-slate-400">
            ← Staff Login
          </a>
        </div>
      </div>
    </AuthLayout>
  )
}
