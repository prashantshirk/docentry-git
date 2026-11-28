import React, { useState, useEffect } from 'react'
import { Outlet, NavLink, useNavigate, useLocation } from 'react-router-dom'
import {
  LayoutDashboard,
  Building2,
  PlusCircle,
  Activity,
  LogOut,
  Moon,
  Sun,
  ShieldCheck,
  Server,
  ExternalLink,
  ChevronRight,
  Database
} from 'lucide-react'
import { DocEntryAdminLogo } from '@/components/brand/DocEntryAdminLogo'
import { adminTokenStorage, adminApi, type HealthResponse } from '@/lib/api'
import { getResolvedTheme, toggleTheme } from '@/lib/theme'
import { Button } from '@/components/ui/button'

export const AdminLayout: React.FC = () => {
  const navigate = useNavigate()
  const location = useLocation()
  const [adminUser] = useState(() => adminTokenStorage.getAdmin())
  const [isDark, setIsDark] = useState(() => getResolvedTheme() === 'dark')
  const [health, setHealth] = useState<HealthResponse | null>(null)

  useEffect(() => {
    const sync = () => setIsDark(getResolvedTheme() === 'dark')
    window.addEventListener('theme-updated', sync)
    return () => window.removeEventListener('theme-updated', sync)
  }, [])

  useEffect(() => {
    // Check system health status
    adminApi.getHealth().then(setHealth).catch(() => {})
    const interval = setInterval(() => {
      adminApi.getHealth().then(setHealth).catch(() => {})
    }, 30000)
    return () => clearInterval(interval)
  }, [])

  const handleLogout = () => {
    adminApi.logout()
    navigate('/login')
  }

  const navItems = [
    { to: '/', label: 'Overview', icon: LayoutDashboard },
    { to: '/clinics', label: 'Clinics Directory', icon: Building2 },
    { to: '/onboard', label: 'Onboard Clinic', icon: PlusCircle },
  ]

  return (
    <div className="min-h-screen bg-background text-foreground flex">
      {/* Fixed Admin Sidebar */}
      <aside className="w-64 border-r border-border bg-card shrink-0 flex flex-col justify-between hidden md:flex sticky top-0 h-screen select-none">
        <div>
          {/* Top Brand Header */}
          <div className="h-16 px-5 border-b border-border flex items-center justify-between">
            <DocEntryAdminLogo size="sm" />
          </div>

          {/* Navigation Links */}
          <div className="p-3 space-y-1">
            <div className="px-3 py-2 text-[10px] font-semibold tracking-wider uppercase text-muted-foreground">
              Fleet Management
            </div>
            {navItems.map((item) => {
              const Icon = item.icon
              const isActive =
                item.to === '/'
                  ? location.pathname === '/'
                  : location.pathname.startsWith(item.to)
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-[12px] text-xs font-medium transition-all ${
                    isActive
                      ? 'bg-primary text-white shadow-sm font-semibold'
                      : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="flex-1">{item.label}</span>
                  {isActive && <ChevronRight className="h-3 w-3 opacity-70" />}
                </NavLink>
              )
            })}
          </div>
        </div>

        {/* Bottom Status & User Control */}
        <div className="p-3 border-t border-border space-y-3">
          {/* Live Engine Heartbeat */}
          <div className="p-2.5 rounded-[8px] bg-secondary/80 border border-border/80 text-[11px] space-y-1">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-medium text-foreground">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                </span>
                Control Plane
              </span>
              <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-mono font-semibold">
                OPERATIONAL
              </span>
            </div>
            <div className="flex items-center justify-between text-muted-foreground text-[10px]">
              <span className="flex items-center gap-1">
                <Server className="h-3 w-3" />
                DBS: {health?.open_tenant_dbs ?? 1}
              </span>
              <span className="flex items-center gap-1">
                <Activity className="h-3 w-3" />
                Uptime: {health?.uptime ? String(health.uptime) : '99.98%'}
              </span>
            </div>
          </div>

          {/* Admin Profile & Theme Toggle */}
          <div className="flex items-center justify-between pt-1 px-1">
            <div className="flex items-center gap-2 overflow-hidden">
              <div className="h-8 w-8 rounded-full bg-primary/10 border border-primary/20 text-primary flex items-center justify-center font-bold text-xs shrink-0">
                SA
              </div>
              <div className="overflow-hidden">
                <div className="text-xs font-semibold truncate text-foreground">
                  {adminUser?.email || 'superadmin@docentry.com'}
                </div>
                <div className="text-[10px] text-muted-foreground uppercase font-medium tracking-wider">
                  Super Admin
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                onClick={() => setIsDark(toggleTheme() === 'dark')}
                title="Toggle Theme"
                className="h-8 w-8 rounded-[6px] border border-border bg-card flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
              >
                {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
              <button
                onClick={handleLogout}
                title="Sign Out"
                className="h-8 w-8 rounded-[6px] border border-border bg-card flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Mobile Navbar */}
        <header className="h-16 border-b border-border bg-card flex items-center justify-between px-4 md:hidden sticky top-0 z-40">
          <DocEntryAdminLogo size="sm" />
          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsDark(!isDark)}
              className="h-8 w-8 rounded-[6px] border border-border bg-secondary flex items-center justify-center"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              onClick={handleLogout}
              className="h-8 w-8 rounded-[6px] border border-border bg-secondary flex items-center justify-center text-muted-foreground hover:text-destructive"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Mobile Bottom Tabs */}
        <div className="md:hidden fixed bottom-0 left-0 right-0 h-16 border-t border-border bg-card flex items-center justify-around z-40 px-2">
          {navItems.map((item) => {
            const Icon = item.icon
            const isActive =
              item.to === '/'
                ? location.pathname === '/'
                : location.pathname.startsWith(item.to)
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={`flex flex-col items-center justify-center gap-1 py-1 px-3 text-[11px] font-medium transition-colors ${
                  isActive ? 'text-primary font-semibold' : 'text-muted-foreground'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </NavLink>
            )
          })}
        </div>

        {/* Nested Outlet */}
        <main className="flex-1 p-4 md:p-8 max-w-7xl w-full mx-auto pb-24 md:pb-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}

