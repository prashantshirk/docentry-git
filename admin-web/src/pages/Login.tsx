import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { adminApi } from '../lib/api'
import { ThemeToggle } from '../components/ThemeToggle'
import { ShieldAlert, Mail, Lock, Loader2, Server, Database, Layers } from 'lucide-react'

export const Login: React.FC = () => {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)

    try {
      await adminApi.login(email, password)
      navigate('/', { replace: true })
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Super admin authentication failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      {/* Top Minimal Header */}
      <header className="w-full border-b border-border bg-background/95 backdrop-blur">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img
              src="/docentry-logo.png"
              alt="DocEntry"
              className="h-8 w-8 object-contain shrink-0"
            />
            <span className="font-bold text-base tracking-tight">DocEntry Control Plane</span>
          </div>
          <div className="flex items-center gap-2.5">
            <ThemeToggle />
            <span className="hidden sm:inline-block text-xs font-mono text-muted-foreground bg-secondary px-2.5 py-1 rounded-md border border-border">
              Super Admin Fleet Orchestrator
            </span>
          </div>
        </div>
      </header>

      {/* Main Two-Column Auth Area */}
      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 py-10">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Left Warm Editorial Panel */}
          <div className="lg:col-span-6">
            <div className="bg-secondary border border-border rounded-lg p-8 sm:p-10 space-y-6">
              <span className="inline-block text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                DocEntry Enterprise Control Plane
              </span>

              <div className="space-y-3">
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight leading-snug">
                  Orchestrate every clinic tenant from one console
                </h1>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Provision isolated SQLite databases, manage clinic branding and visibility controls, rotate publishable keys, and monitor fleet health.
                </p>
              </div>
            </div>
          </div>

          {/* Right Auth Form */}
          <div className="lg:col-span-6 max-w-md w-full mx-auto">
            <div className="text-center lg:text-left mb-5">
              <h2 className="text-xl font-bold tracking-tight">Sign in to Master Admin</h2>
              <p className="text-xs text-muted-foreground mt-1">
                Authorized platform administrators only.
              </p>
            </div>

            <div className="bg-card border border-border rounded-2xl p-6 sm:p-7 shadow-sm space-y-5">
              {error && (
                <div className="flex items-start gap-2.5 p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs">
                  <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label htmlFor="admin-email" className="block text-xs font-semibold mb-1.5">
                    Admin Email *
                  </label>
                  <div className="relative">
                    <Mail className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="admin-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      placeholder="admin@docentry.app"
                      className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="admin-password" className="block text-xs font-semibold mb-1.5">
                    Master Password *
                  </label>
                  <div className="relative">
                    <Lock className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="admin-password"
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      placeholder="Enter master password"
                      className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 font-semibold text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Authenticating...
                    </>
                  ) : (
                    'Access Control Plane'
                  )}
                </button>
              </form>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}
