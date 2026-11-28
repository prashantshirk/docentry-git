import React from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Login } from './pages/Login'
import { Dashboard } from './pages/Dashboard'
import { Appointments } from './pages/Appointments'
import { Queue } from './pages/Queue'
import { Patients } from './pages/Patients'
import { Consultation } from './pages/Consultation'
import { Billing } from './pages/Billing'
import { Reminders } from './pages/Reminders'
import { Analytics } from './pages/Analytics'
import { Settings } from './pages/Settings'
import { TeamChat } from './pages/TeamChat'
import { PublicBooking } from './pages/PublicBooking'
import { PatientLogin } from './pages/portal/PatientLogin'
import { PatientDashboard } from './pages/portal/PatientDashboard'
import { AppLayout } from './components/layout/AppLayout'
import { CommandPalette } from './components/CommandPalette'
import { tokenStorage, patientTokenStorage } from './lib/api'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30 * 1000, // 30 seconds
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
})

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const token = tokenStorage.getAccess()
  if (!token) {
    return <Navigate to="/login" replace />
  }
  return <AppLayout>{children}</AppLayout>
}

const DoctorOnlyRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const token = tokenStorage.getAccess()
  const user = tokenStorage.getUser()
  if (!token) {
    return <Navigate to="/login" replace />
  }
  if (user?.role === 'staff' || user?.role === 'receptionist') {
    return <Navigate to="/" replace />
  }
  return <AppLayout>{children}</AppLayout>
}

const PatientProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const token = patientTokenStorage.getAccess()
  if (!token) {
    return <Navigate to="/portal/login" replace />
  }
  return <>{children}</>
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        {/* Global Keyboard Command Palette (Ctrl+K) */}
        <CommandPalette />

        <Routes>
          {/* Public Auth Screen (Screen 1) */}
          <Route path="/login" element={<Login />} />

          {/* Public Self-Service Booking Page (Screen 11) */}
          <Route path="/book" element={<PublicBooking />} />

          {/* Patient Portal Screens */}
          <Route path="/portal/login" element={<PatientLogin />} />
          <Route
            path="/portal"
            element={
              <PatientProtectedRoute>
                <PatientDashboard />
              </PatientProtectedRoute>
            }
          />

          {/* Authenticated Practice Workspace Screens */}
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <Dashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/appointments"
            element={
              <ProtectedRoute>
                <Appointments />
              </ProtectedRoute>
            }
          />
          <Route
            path="/queue"
            element={
              <ProtectedRoute>
                <Queue />
              </ProtectedRoute>
            }
          />
          <Route
            path="/patients"
            element={
              <ProtectedRoute>
                <Patients />
              </ProtectedRoute>
            }
          />
          <Route
            path="/consultation"
            element={
              <DoctorOnlyRoute>
                <Consultation />
              </DoctorOnlyRoute>
            }
          />
          <Route
            path="/billing"
            element={
              <ProtectedRoute>
                <Billing />
              </ProtectedRoute>
            }
          />
          <Route
            path="/reminders"
            element={
              <ProtectedRoute>
                <Reminders />
              </ProtectedRoute>
            }
          />
          <Route
            path="/analytics"
            element={
              <ProtectedRoute>
                <Analytics />
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings"
            element={
              <ProtectedRoute>
                <Settings />
              </ProtectedRoute>
            }
          />
          <Route
            path="/chat"
            element={
              <ProtectedRoute>
                <TeamChat />
              </ProtectedRoute>
            }
          />

          {/* Fallback to Dashboard */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  )
}
