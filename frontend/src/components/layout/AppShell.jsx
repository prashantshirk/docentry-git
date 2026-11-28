import React from 'react'
import { Activity, LogOut, ShieldCheck, HeartPulse } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'

export function AppShell({ title, subtitle, userBadge = "Admin System", children, onLogout }) {
  return (
    <div className="min-h-screen bg-[#0b0f19] text-slate-100 flex flex-col font-sans relative selection:bg-teal-500/30 selection:text-teal-200">
      {/* Top Telemetry Bar */}
      <header className="sticky top-0 z-40 glass-panel border-b border-slate-800/80 px-6 py-3.5 flex items-center justify-between shadow-xl">
        <div className="flex items-center gap-3.5">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-teal-500/20 to-emerald-500/10 border border-teal-500/30 flex items-center justify-center text-teal-400 shadow-md">
            <HeartPulse className="h-6 w-6 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold tracking-tight text-white">{title}</h1>
              <Badge variant="default" className="text-[10px] uppercase font-mono tracking-wider">
                {userBadge}
              </Badge>
            </div>
            {subtitle && <p className="text-xs text-slate-400 font-medium">{subtitle}</p>}
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="hidden sm:flex items-center gap-2 text-xs text-slate-400 bg-slate-900/60 px-3 py-1.5 rounded-lg border border-slate-800">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <span className="font-mono text-[11px]">STATUS: CONNECTED</span>
          </div>
          
          <Button
            variant="destructive"
            size="sm"
            onClick={onLogout || (() => window.location.href = '/logout')}
            className="flex items-center gap-1.5 font-medium"
          >
            <LogOut className="h-4 w-4" />
            <span>Logout</span>
          </Button>
        </div>
      </header>

      {/* Main Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        {children}
      </main>

      {/* Subtle Footer */}
      <footer className="border-t border-slate-800/40 py-4 px-6 text-center text-xs text-slate-500 font-mono">
        DocEntry Health Telemetry & Management • Precision Hospital OS
      </footer>
    </div>
  )
}
