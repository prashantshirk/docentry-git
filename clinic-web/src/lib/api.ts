import { clinicConfig } from '../config/clinic'

export interface ApiErrorPayload {
  error?: {
    code?: string
    message?: string
    details?: string
  }
  message?: string
}

export class ApiError extends Error {
  code: string
  status: number
  details?: string

  constructor(status: number, message: string, code: string = 'API_ERROR', details?: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

interface RequestOptions extends RequestInit {
  skipAuth?: boolean
}

let isRefreshing = false
let refreshSubscribers: ((token: string) => void)[] = []

function subscribeTokenRefresh(cb: (token: string) => void) {
  refreshSubscribers.push(cb)
}

function onRefreshed(token: string) {
  refreshSubscribers.forEach(cb => cb(token))
  refreshSubscribers = []
}

export const tokenStorage = {
  getAccess: () => localStorage.getItem('clinic_access_token'),
  setAccess: (token: string) => localStorage.setItem('clinic_access_token', token),
  clear: () => {
    localStorage.removeItem('clinic_access_token')
    localStorage.removeItem('clinic_user')
  },
  getUser: () => {
    try {
      const raw = localStorage.getItem('clinic_user')
      return raw ? JSON.parse(raw) : null
    } catch {
      return null
    }
  },
  setUser: (user: any) => localStorage.setItem('clinic_user', JSON.stringify(user)),
}

export const patientTokenStorage = {
  getAccess: () => localStorage.getItem('clinic_patient_token'),
  setAccess: (token: string) => localStorage.setItem('clinic_patient_token', token),
  clear: () => {
    localStorage.removeItem('clinic_patient_token')
    localStorage.removeItem('clinic_patient_info')
  },
  getPatient: () => {
    try {
      const raw = localStorage.getItem('clinic_patient_info')
      return raw ? JSON.parse(raw) : null
    } catch {
      return null
    }
  },
  setPatient: (patient: any) => localStorage.setItem('clinic_patient_info', JSON.stringify(patient)),
}

export async function apiClient<T>(endpoint: string, options: RequestOptions = {}): Promise<T> {
  const url = endpoint.startsWith('http') ? endpoint : `${clinicConfig.apiUrl}${endpoint}`

  const headers = new Headers(options.headers || {})
  headers.set('X-Clinic-Id', clinicConfig.clinicId)
  headers.set('X-Clinic-Key', clinicConfig.clinicKey)

  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json')
  }

  const isPortal = endpoint.includes('/portal/')
  const accessToken = isPortal ? patientTokenStorage.getAccess() : tokenStorage.getAccess()
  if (accessToken && !options.skipAuth) {
    headers.set('Authorization', `Bearer ${accessToken}`)
  }

  // Include credentials for httpOnly refresh cookie
  options.credentials = 'include'
  options.headers = headers

  try {
    const response = await fetch(url, options)

    // Handle token refresh on 401
    if (response.status === 401 && !options.skipAuth && !endpoint.includes('/auth/login') && !endpoint.includes('/auth/refresh')) {
      if (isPortal) {
        patientTokenStorage.clear()
        window.location.href = '/portal/login'
        throw new ApiError(401, 'Patient session expired. Please log in again.', 'SESSION_EXPIRED')
      }
      if (!isRefreshing) {
        isRefreshing = true
        try {
          const refreshRes = await fetch(`${clinicConfig.apiUrl}/api/clinic/auth/refresh`, {
            method: 'POST',
            headers: {
              'X-Clinic-Id': clinicConfig.clinicId,
              'X-Clinic-Key': clinicConfig.clinicKey,
              'Content-Type': 'application/json',
            },
            credentials: 'include',
          })

          if (refreshRes.ok) {
            const data = await refreshRes.json()
            tokenStorage.setAccess(data.access_token)
            onRefreshed(data.access_token)
            isRefreshing = false

            // Retry original request
            headers.set('Authorization', `Bearer ${data.access_token}`)
            return apiClient<T>(endpoint, { ...options, headers })
          } else {
            tokenStorage.clear()
            window.location.href = '/login'
            throw new ApiError(401, 'Session expired. Please log in again.', 'SESSION_EXPIRED')
          }
        } catch (e) {
          isRefreshing = false
          tokenStorage.clear()
          window.location.href = '/login'
          throw e
        }
      } else {
        // Wait for token refresh
        return new Promise<T>((resolve) => {
          subscribeTokenRefresh((newToken: string) => {
            headers.set('Authorization', `Bearer ${newToken}`)
            resolve(apiClient<T>(endpoint, { ...options, headers }))
          })
        })
      }
    }

    if (!response.ok) {
      let errorData: ApiErrorPayload = {}
      try {
        errorData = await response.json()
      } catch {
        // Fallback for non-JSON errors
      }

      const msg = errorData.error?.message || errorData.message || response.statusText || 'An unexpected error occurred'
      const code = errorData.error?.code || `HTTP_${response.status}`
      throw new ApiError(response.status, msg, code, errorData.error?.details)
    }

    if (response.status === 204) {
      return {} as T
    }

    return await response.json()
  } catch (err: any) {
    if (err instanceof ApiError) {
      throw err
    }
    throw new ApiError(0, err?.message || 'Network error, please check connection', 'NETWORK_ERROR')
  }
}

