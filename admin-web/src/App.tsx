import React from 'react'
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'sonner'
import { adminTokenStorage } from '@/lib/api'
import { AdminLayout } from '@/components/layout/AdminLayout'
import { Login } from '@/pages/Login'
import { Overview } from '@/pages/Overview'
import { Clinics } from '@/pages/Clinics'
import { OnboardClinic } from '@/pages/OnboardClinic'
import { ClinicDetail } from '@/pages/ClinicDetail'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 30, // 30s
      refetchOnWindowFocus: false,
    },
  },
})

// Protected Route Guard
const ProtectedAdminRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const token = adminTokenStorage.getAccess()
  const location = useLocation()

  if (!token) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  return <>{children}</>
}

export const App: React.FC = () => {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          {/* Public Super Admin Login */}
          <Route path="/login" element={<Login />} />

          {/* Protected Multi-Tenant Fleet Administration */}
          <Route
            path="/"
            element={
              <ProtectedAdminRoute>
                <AdminLayout />
              </ProtectedAdminRoute>
            }
          >
            <Route index element={<Overview />} />
            <Route path="clinics" element={<Clinics />} />
            <Route path="clinics/:id" element={<ClinicDetail />} />
            <Route path="onboard" element={<OnboardClinic />} />
          </Route>

          {/* Catch-all fallback */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>

      {/* Global Toast Notifications */}
      <Toaster
        position="top-right"
        toastOptions={{
          style: {
            borderRadius: '12px',
            border: '1px solid var(--border)',
            background: 'var(--card)',
            color: 'var(--foreground)',
          },
        }}
      />
    </QueryClientProvider>
  )
}

export default App

