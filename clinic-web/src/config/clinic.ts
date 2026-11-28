export interface PortalFeatures {
  show_appointments: boolean
  show_prescriptions: boolean
  show_billing: boolean
  show_queue_token: boolean
  show_public_booking: boolean
  portal_allow_cancel: boolean
}

export const defaultPortalFeatures: PortalFeatures = {
  show_appointments: true,
  show_prescriptions: true,
  show_billing: true,
  show_queue_token: true,
  show_public_booking: true,
  portal_allow_cancel: true,
}

export interface ClinicConfig {
  apiUrl: string
  clinicId: string
  clinicKey: string
  clinicName: string
  tagline: string
  doctorName: string
  speciality: string
  address: string
  phone: string
  email: string
  logoUrl?: string
  brandColor: string
  regNumber: string
  portalFeatures: PortalFeatures
}

export const clinicConfig: ClinicConfig = {
  apiUrl: import.meta.env.VITE_API_URL || 'https://clinic-api.prashantshirke.me',
  clinicId: import.meta.env.VITE_CLINIC_ID || 'clinic_demo',
  clinicKey: import.meta.env.VITE_CLINIC_KEY || 'demo_key_secret_123',
  clinicName: import.meta.env.VITE_CLINIC_NAME || 'DocEntry Clinic Care',
  tagline: import.meta.env.VITE_CLINIC_TAGLINE || 'Modern clinical care, appointments, and patient records.',
  doctorName: import.meta.env.VITE_DOCTOR_NAME || 'Dr. John Watson',
  speciality: import.meta.env.VITE_SPECIALITY || 'General Physician & Family Medicine',
  address: import.meta.env.VITE_CLINIC_ADDRESS || '124 Healthcare Boulevard, Medical District',
  phone: import.meta.env.VITE_CLINIC_PHONE || '+1 (555) 234-5678',
  email: import.meta.env.VITE_CLINIC_EMAIL || 'care@docentryclinic.com',
  logoUrl: import.meta.env.VITE_LOGO_URL || '',
  brandColor: import.meta.env.VITE_BRAND_COLOR || '#ff4f00', // Zapier Saturated Orange Signature
  regNumber: import.meta.env.VITE_REG_NUMBER || 'MED-2026-90812',
  portalFeatures: { ...defaultPortalFeatures },
}

/**
 * Dynamically injects clinic brand theme into CSS variables
 */
export function applyBrandTheme(colorHex: string = clinicConfig.brandColor) {
  try {
    if (colorHex) {
      document.documentElement.style.setProperty('--primary', colorHex)
      document.documentElement.style.setProperty('--ring', colorHex)
    }
    document.title = clinicConfig.clinicName
  } catch (e) {
    console.error('Failed to apply brand theme color', e)
  }
}

export async function loadClinicBranding(): Promise<ClinicConfig> {
  applyBrandTheme(clinicConfig.brandColor)
  try {
    const res = await fetch(`${clinicConfig.apiUrl}/api/public/clinic/${encodeURIComponent(clinicConfig.clinicId)}/branding`)
    if (!res.ok) return clinicConfig
    const data = await res.json()
    if (data.clinic_name) clinicConfig.clinicName = data.clinic_name
    if (data.logo_url !== undefined) clinicConfig.logoUrl = data.logo_url || clinicConfig.logoUrl
    if (data.brand_color) clinicConfig.brandColor = data.brand_color
    if (data.tagline) clinicConfig.tagline = data.tagline
    if (data.phone) clinicConfig.phone = data.phone
    if (data.address) clinicConfig.address = data.address
    if (data.portal_features) {
      clinicConfig.portalFeatures = { ...defaultPortalFeatures, ...data.portal_features }
    }
    applyBrandTheme(clinicConfig.brandColor)
    if (clinicConfig.clinicName) {
      document.title = clinicConfig.clinicName
    }
    if (clinicConfig.logoUrl) {
      const link = document.querySelector<HTMLLinkElement>("link[rel~='icon']")
      if (link) link.href = clinicConfig.logoUrl
    }
    window.dispatchEvent(new Event('clinic-branding-updated'))
  } catch {
    // Non-fatal fallback to env vars
  }
  return clinicConfig
}

