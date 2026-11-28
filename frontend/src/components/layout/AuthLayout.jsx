import React from 'react'
import { Activity, Shield } from 'lucide-react'

export function AuthLayout({ children, title, subtitle, icon: Icon = Activity }) {
  return (
    <div className="min-h-screen w-full flex items-center justify-center p-4 bg-[#0b0f19] relative overflow-hidden">
      {/* Background Decorative Gradients */}
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-teal-500/10 rounded-full blur-[120px] pointer-events-none" />
      <div className="absolute bottom-10 right-10 w-[350px] h-[350px] bg-indigo-500/10 rounded-full blur-[100px] pointer-events-none" />

      {/* Auth Card */}
      <div className="w-full max-w-md relative z-10">
        <div className="glass-card rounded-2xl p-8 border border-slate-800 shadow-2xl space-y-6">
          {/* Header */}
          <div className="text-center space-y-2">
            <div className="inline-flex items-center justify-center h-14 w-14 rounded-2xl bg-teal-500/10 border border-teal-500/30 text-teal-400 mb-2 shadow-inner shadow-teal-500/20">
              <Icon className="h-7 w-7 animate-pulse" />
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-white">{title}</h1>
            {subtitle && <p className="text-xs text-slate-400 font-medium">{subtitle}</p>}
          </div>

          {children}

          {/* Footer security tag */}
          <div className="pt-4 border-t border-slate-800/60 flex items-center justify-center gap-1.5 text-[11px] text-slate-500 font-mono">
            <Shield className="h-3.5 w-3.5 text-teal-500/70" />
            <span>CLINICAL DATA ENCRYPTION • VERIFIED ACCESSIBILITY</span>
          </div>
        </div>
      </div>
    </div>
  )
}
