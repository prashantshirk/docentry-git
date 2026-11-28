import React, { useState, useEffect } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard,
  Calendar,
  Users,
  Clock,
  Receipt,
  BellRing,
  BarChart3,
  Settings,
  LogOut,
  Moon,
  Sun,
  Stethoscope,
  Menu,
  X,
  Shield,
  Activity,
  MessageSquare,
} from 'lucide-react'
import { clinicConfig, loadClinicBranding } from '@/config/clinic'
import { tokenStorage } from '@/lib/api'
import { getResolvedTheme, toggleTheme } from '@/lib/theme'
import { Button } from '@/components/ui/button'
import { ClinicBrandLogo } from '@/components/ClinicBrandLogo'

interface NavItem {
  name: string
  href: string
  icon: React.ElementType
}

const navItems: NavItem[] = [
  { name: 'Dashboard', href: '/', icon: LayoutDashboard },
  { name: 'Schedule', href: '/appointments', icon: Calendar },
  { name: 'Walk-in Queue', href: '/queue', icon: Clock },
  { name: 'Patients', href: '/patients', icon: Users },
  { name: 'Consultation & Rx', href: '/consultation', icon: Stethoscope },
  { name: 'Billing & Invoices', href: '/billing', icon: Receipt },
  { name: 'Reminders', href: '/reminders', icon: BellRing },
  { name: 'Patient Messages', href: '/chat', icon: MessageSquare },
  { name: 'Analytics', href: '/analytics', icon: BarChart3 },
  { name: 'Settings', href: '/settings', icon: Settings },
]

export const AppLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation()
  const navigate = useNavigate()
  const user = tokenStorage.getUser()
  const isRestrictedStaff = user?.role === 'staff' || user?.role === 'receptionist'
  const visibleNavItems = isRestrictedStaff
    ? navItems.filter((item) => item.href !== '/consultation')
    : navItems

  const [darkMode, setDarkMode] = useState(() => getResolvedTheme() === 'dark')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  useEffect(() => {
    loadClinicBranding()
    const sync = () => setDarkMode(getResolvedTheme() === 'dark')
    window.addEventListener('theme-updated', sync)
    return () => window.removeEventListener('theme-updated', sync)
  }, [])

  const handleLogout = () => {
    tokenStorage.clear()
    navigate('/login')
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col md:flex-row antialiased">
      {/* 1. DESKTOP WORKSPACE SIDEBAR */}
      <aside className="hidden md:flex flex-col w-64 border-r border-border bg-card shrink-0 sticky top-0 h-screen z-30 select-none">
        {/* Clinic Identity Station Header */}
        <div className="h-16 px-4 border-b border-border flex items-center gap-3">
          <ClinicBrandLogo size="sm" />
          <div className="min-w-0 flex-1">
            <h1 className="font-bold text-xs text-foreground tracking-tight truncate leading-tight">
              {clinicConfig.clinicName}
            </h1>
            <p className="text-[11px] text-muted-foreground truncate mt-0.5 flex items-center gap-1.5 font-mono">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></span>
              <span className="truncate">{clinicConfig.doctorName}</span>
            </p>
          </div>
        </div>

        {/* Primary Station Navigation */}
        <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto">
          <p className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/70">
            Clinical Practice
          </p>
          {visibleNavItems.map((item) => {
            const Icon = item.icon
            const isActive = location.pathname === item.href
            return (
              <Link
                key={item.name}
                to={item.href}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-medium transition-colors ${isActive
                    ? 'bg-primary text-primary-foreground font-semibold shadow-xs'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted/80'
                  }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-primary-foreground' : 'text-muted-foreground'}`} />
                <span className="truncate">{item.name}</span>
              </Link>
            )
          })}
        </nav>

        {/* Public & Patient Portals Link */}
        <div className="px-3 py-2 border-t border-border space-y-1">
          <p className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/70">
            Public & Patient Portals
          </p>
          <a
            href="/book"
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-between px-3 py-1.5 rounded-md text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-colors"
          >
            <span>Public Booking (/book)</span>
            <span className="text-[10px] text-primary font-semibold">↗</span>
          </a>
          <a
            href="/portal/login"
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-between px-3 py-1.5 rounded-md text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/80 transition-colors"
          >
            <span>Patient Portal (/portal)</span>
            <span className="text-[10px] text-primary font-semibold">↗</span>
          </a>
        </div>

        {/* User & Station Footer */}
        <div className="p-3 border-t border-border bg-muted/30">
          <div className="flex items-center justify-between gap-2 p-1.5 rounded-md bg-card border border-border/80">
            <div className="flex items-center gap-2 min-w-0">
              <div className="h-7 w-7 rounded bg-primary/10 text-primary flex items-center justify-center font-bold text-xs shrink-0">
                {user?.name ? user.name[0].toUpperCase() : 'D'}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-foreground truncate leading-tight">
                  {user?.name || clinicConfig.doctorName}
                </p>
                <p className="text-[10px] text-muted-foreground capitalize leading-tight">
                  {user?.role || 'Doctor'}
                </p>
              </div>
            </div>
            <div className="flex items-center">
              <button
                type="button"
                className="p-1.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                onClick={() => setDarkMode(toggleTheme() === 'dark')}
                title="Toggle Theme"
              >
                {darkMode ? <Sun className="h-3.5 w-3.5 text-amber-500" /> : <Moon className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                className="p-1.5 rounded hover:bg-destructive/10 text-destructive/80 hover:text-destructive transition-colors"
                onClick={handleLogout}
                title="Log Out"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* 2. MOBILE TOP BAR */}
      <header className="md:hidden sticky top-0 z-30 bg-card border-b border-border px-4 h-14 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <ClinicBrandLogo size="sm" />
          <span className="font-bold text-xs truncate max-w-[200px] text-foreground">
            {clinicConfig.clinicName}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-muted-foreground"
            onClick={() => setDarkMode(!darkMode)}
          >
            {darkMode ? <Sun className="h-4 w-4 text-amber-500" /> : <Moon className="h-4 w-4" />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-muted-foreground"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </Button>
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden fixed inset-x-0 top-14 bottom-0 z-20 bg-background/95 backdrop-blur-md p-4 space-y-1 overflow-y-auto">
          {visibleNavItems.map((item) => {
            const Icon = item.icon
            const isActive = location.pathname === item.href
            return (
              <Link
                key={item.name}
                to={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors ${isActive ? 'bg-primary text-primary-foreground font-semibold' : 'text-muted-foreground hover:bg-muted'
                  }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.name}</span>
              </Link>
            )
          })}
          <div className="pt-2 mt-2 border-t border-border space-y-1">
            <a
              href="/book"
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-between px-3 py-2 rounded-md text-xs font-medium text-muted-foreground hover:bg-muted"
            >
              <span>Public Booking Page (/book)</span>
              <span>↗</span>
            </a>
            <a
              href="/portal/login"
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-between px-3 py-2 rounded-md text-xs font-medium text-muted-foreground hover:bg-muted"
            >
              <span>Patient Health Portal (/portal)</span>
              <span>↗</span>
            </a>
          </div>
          <div className="pt-4 mt-4 border-t border-border">
            <Button variant="outline" className="w-full justify-center gap-2 text-destructive" onClick={handleLogout}>
              <LogOut className="h-4 w-4" />
              <span>Log out</span>
            </Button>
          </div>
        </div>
      )}

      {/* 3. MAIN CLINICAL WORKSPACE VIEWPORT */}
      <main className="flex-1 overflow-x-hidden min-h-[calc(100vh-56px)] md:min-h-screen pb-20 md:pb-6 flex flex-col">
        <div className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          {children}
        </div>
      </main>

      {/* 4. MOBILE BOTTOM BAR */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-card border-t border-border flex items-center justify-around h-14 px-1">
        {[
          { name: 'Dashboard', href: '/', icon: LayoutDashboard },
          { name: 'Schedule', href: '/appointments', icon: Calendar },
          { name: 'Queue', href: '/queue', icon: Clock },
          { name: 'Patients', href: '/patients', icon: Users },
          { name: 'Billing', href: '/billing', icon: Receipt },
        ].map((item) => {
          const Icon = item.icon
          const isActive = location.pathname === item.href
          return (
            <Link
              key={item.name}
              to={item.href}
              className={`flex flex-col items-center gap-1 px-3 py-1 text-[10px] font-medium transition-colors ${isActive ? 'text-primary font-bold' : 'text-muted-foreground'
                }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.name}</span>
            </Link>
          )
        })}
      </nav>
    </div>
  )
}
