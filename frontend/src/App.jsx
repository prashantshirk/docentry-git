import React from 'react'
import { AdminLogin } from '@/pages/AdminLogin'
import { PatientLogin } from '@/pages/PatientLogin'
import { PatientSignup } from '@/pages/PatientSignup'
import { AdminDashboard } from '@/pages/AdminDashboard'
import { PatientDashboard } from '@/pages/PatientDashboard'

export default function App() {
  const path = window.location.pathname

  if (path === '/login') {
    return <AdminLogin />
  }

  if (path === '/patient/login') {
    return <PatientLogin />
  }

  if (path === '/patient/signup') {
    return <PatientSignup />
  }

  if (path === '/patient/dashboard') {
    return <PatientDashboard />
  }

  // Default route / (Home -> Admin Dashboard)
  return <AdminDashboard />
}
