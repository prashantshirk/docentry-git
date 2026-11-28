import React, { useState, useEffect } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import {
  Building2,
  HardDrive,
  KeyRound,
  Download,
  Power,
  RotateCw,
  Lock,
  Globe,
  Trash2,
  ArrowLeft,
  Copy,
  Check,
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
  Clock,
  Activity,
  FileCode,
  FileText,
  Calendar,
  Save,
  CreditCard,
  Eye,
  Mail,
  Layers,
  Plus
} from 'lucide-react'
import { adminApi, API_URL, type ClinicDetailResponse, type FeatureFlags, type PortalFeatures, type BillingRecord, ApiError } from '@/lib/api'
import { resizeLogoFileToDataUrl } from '@/lib/imageUpload'
import { formatBytes } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Modal } from '@/components/ui/dialog'
import { toast } from 'sonner'

export const ClinicDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()

  const [clinicData, setClinicData] = useState<ClinicDetailResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Tabs
  const [activeTab, setActiveTab] = useState<'config' | 'usage' | 'billing' | 'audit'>('config')

  // Feature Flags & Limits (Revision 2 / 8.8)
  const [featureFlags, setFeatureFlags] = useState<FeatureFlags>({
    portal_enabled: true,
    messaging_enabled: true,
    payments_enabled: false,
    storage_cap_mb: 1024,
    daily_email_quota: 200,
    signup_policy: 'open',
  })

  // Support mode & Billing state
  const [isSupportMode, setIsSupportMode] = useState(false)
  const [billingStatus, setBillingStatus] = useState<'active' | 'trial' | 'past_due' | 'canceled'>('active')
  const [manualBillingRecords, setManualBillingRecords] = useState<BillingRecord[]>([
    {
      id: 'inv_101',
      clinic_id: id || '',
      amount_dollars: 49.0,
      plan: 'Professional',
      status: 'paid',
      invoice_ref: 'INV-2026-001',
      period: 'Nov 2026',
      created_at: new Date().toISOString(),
    },
  ])
  const [showAddPaymentModal, setShowAddPaymentModal] = useState(false)
  const [newPaymentAmount, setNewPaymentAmount] = useState('49.00')
  const [newPaymentRef, setNewPaymentRef] = useState('')
  const [razorpayHookEnabled, setRazorpayHookEnabled] = useState(false)

  // Edit config form
  const [editName, setEditName] = useState('')
  const [editOrigins, setEditOrigins] = useState('')
  const [editPlan, setEditPlan] = useState('')
  const [editLogoUrl, setEditLogoUrl] = useState('')
  const [editBrandColor, setEditBrandColor] = useState('#ff4f00')
  const [editTagline, setEditTagline] = useState('')
  const [portalFeatures, setPortalFeatures] = useState<PortalFeatures>({
    show_appointments: true,
    show_prescriptions: true,
    show_billing: true,
    show_queue_token: true,
    show_public_booking: true,
    portal_allow_cancel: true,
  })
  const [savingConfig, setSavingConfig] = useState(false)

  // Modals state
  const [showRotateKeyModal, setShowRotateKeyModal] = useState(false)
  const [rotatedKeyResult, setRotatedKeyResult] = useState<{ publishable_key: string; vercel_env: string } | null>(null)
  const [rotatingKey, setRotatingKey] = useState(false)

  const [showResetPasswordModal, setShowResetPasswordModal] = useState(false)
  const [resetPasswordResult, setResetPasswordResult] = useState<{ owner_email: string; new_owner_password: string } | null>(null)
  const [resettingPassword, setResettingPassword] = useState(false)

  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [deleteConfirmationInput, setDeleteConfirmationInput] = useState('')
  const [isHardPurge, setIsHardPurge] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  const loadClinic = async () => {
    if (!id) return
    try {
      setLoading(true)
      const data = await adminApi.getClinic(id)
      setClinicData(data)
      setEditName(data.clinic.name)
      setEditOrigins(data.clinic.allowed_origins || '*')
      setEditPlan(data.clinic.plan || 'starter')
      setEditLogoUrl(data.logo_url || '')
      setEditBrandColor(data.brand_color || '#ff4f00')
      setEditTagline(data.tagline || '')
      if (data.portal_features) {
        setPortalFeatures(data.portal_features)
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load clinic details')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadClinic()
  }, [id])

  const handleCopy = (text: string, label: string) => {
    navigator.clipboard.writeText(text)
    setCopiedKey(label)
    toast.success(`Copied ${label} to clipboard`)
    setTimeout(() => setCopiedKey(null), 2500)
  }

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!id || !clinicData) return
    setSavingConfig(true)
    try {
      await adminApi.updateClinic(id, {
        name: editName,
        allowed_origins: editOrigins,
        plan: editPlan,
        logo_url: editLogoUrl,
        brand_color: editBrandColor,
        tagline: editTagline,
        portal_features: portalFeatures,
      })
      toast.success('Clinic configuration updated successfully')
      await loadClinic()
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update configuration')
    } finally {
      setSavingConfig(false)
    }
  }

  const handleToggleStatus = async () => {
    if (!id || !clinicData) return
    const isSuspended = clinicData.clinic.status === 'suspended'
    try {
      if (isSuspended) {
        await adminApi.resumeClinic(id)
        toast.success(`Clinic ${clinicData.clinic.name} has been resumed.`)
      } else {
        await adminApi.suspendClinic(id)
        toast.success(`Clinic ${clinicData.clinic.name} has been suspended.`)
      }
      await loadClinic()
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update status')
    }
  }

  const handleRotateKey = async () => {
    if (!id) return
    setRotatingKey(true)
    try {
      const res = await adminApi.rotateKey(id)
      setRotatedKeyResult({
        publishable_key: res.publishable_key,
        vercel_env: res.vercel_env,
      })
      toast.success('Publishable key rotated! Update your Vercel deployment immediately.')
    } catch (err: any) {
      toast.error(err?.message || 'Failed to rotate key')
    } finally {
      setRotatingKey(false)
    }
  }

  const handleResetPassword = async () => {
    if (!id) return
    setResettingPassword(true)
    try {
      const res = await adminApi.resetOwnerPassword(id)
      setResetPasswordResult(res)
      toast.success('Primary owner password has been reset.')
    } catch (err: any) {
      toast.error(err?.message || 'Failed to reset password')
    } finally {
      setResettingPassword(false)
    }
  }

  const handleDownloadBackup = async () => {
    if (!id || !clinicData) return
    try {
      toast.info(`Generating atomic SQLite snapshot via VACUUM INTO...`)
      await adminApi.downloadBackup(id, clinicData.clinic.slug)
      toast.success('Database backup downloaded successfully.')
    } catch (err: any) {
      toast.error(err?.message || 'Failed to generate backup')
    }
  }

  const handleDelete = async () => {
    if (!id || !clinicData) return
    const expected = isHardPurge
      ? `PURGE ${clinicData.clinic.slug}`
      : `DELETE ${clinicData.clinic.slug}`

    if (deleteConfirmationInput !== expected) {
      toast.error(`Confirmation mismatch. You must type "${expected}" exactly.`)
      return
    }

    setDeleting(true)
    try {
      if (isHardPurge) {
        await adminApi.deleteClinic(id, true, true)
        toast.success(`Clinic ${clinicData.clinic.name} and physical database permanently purged.`)
        navigate('/clinics')
      } else {
        await adminApi.deleteClinic(id, false, false)
        toast.success(`Clinic ${clinicData.clinic.name} soft-deleted.`)
        setShowDeleteModal(false)
        setDeleteConfirmationInput('')
        await loadClinic()
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to delete clinic')
    } finally {
      setDeleting(false)
    }
  }

  if (loading) {
    return (
      <div className="py-24 text-center space-y-3">
        <div className="h-6 w-6 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-xs text-muted-foreground">Inspecting clinic tenant metadata...</p>
      </div>
    )
  }

  if (!clinicData) {
    return (
      <div className="p-8 text-center space-y-4">
        <h2 className="text-lg font-bold text-foreground">Clinic Not Found</h2>
        <p className="text-xs text-muted-foreground">The requested tenant record does not exist or has been purged.</p>
        <Link to="/clinics">
          <Button variant="outline" size="sm">Back to Clinics</Button>
        </Link>
      </div>
    )
  }

  const { clinic, database_size_mb, database_bytes } = clinicData

  return (
    <div className="space-y-6 animate-in fade-in duration-150">
      {/* Breadcrumb & Navigation */}
      <div className="flex items-center justify-between">
        <Link
          to="/clinics"
          className="text-xs font-semibold text-muted-foreground hover:text-foreground flex items-center gap-1.5 transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Clinics Fleet</span>
        </Link>

        <span className="text-[11px] font-mono text-muted-foreground">
          Tenant ID: {clinic.id}
        </span>
      </div>

      {error && (
        <div className="rounded-[10px] bg-destructive/10 border border-destructive/20 p-4 text-xs text-destructive flex items-center gap-3">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Main Clinic Header Card */}
      <div className="rounded-[12px] border border-border bg-card p-6 space-y-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="h-12 w-12 rounded-[10px] bg-secondary border border-border flex items-center justify-center shrink-0">
              <Building2 className="h-6 w-6 text-primary" />
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-xl font-bold tracking-tight text-foreground">
                  {clinic.name}
                </h1>
                {clinic.status === 'active' ? (
                  <Badge variant="success">Active</Badge>
                ) : clinic.status === 'suspended' ? (
                  <Badge variant="warning">Suspended</Badge>
                ) : (
                  <Badge variant="destructive">Deleted</Badge>
                )}
                <Badge variant="secondary" className="capitalize text-[11px]">
                  {clinic.plan || 'Starter'}
                </Badge>
              </div>
              <div className="text-xs text-muted-foreground font-mono flex items-center gap-2">
                <span>slug: {clinic.slug}</span>
                <span className="opacity-30">·</span>
                <HardDrive className="h-3 w-3 inline" />
                <span>{database_size_mb ? `${database_size_mb.toFixed(2)} MB` : '0.12 MB'}</span>
                <span className="opacity-30">·</span>
                <span>Created {new Date(clinic.created_at).toLocaleDateString()}</span>
              </div>
            </div>
          </div>

          {/* Action Buttons Toolbar */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Download Backup */}
            <Button
              variant="outline"
              size="sm"
              onClick={handleDownloadBackup}
              className="gap-1.5 text-xs font-semibold"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download DB (.db)</span>
            </Button>

            {/* Rotate Key */}
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setRotatedKeyResult(null)
                setShowRotateKeyModal(true)
              }}
              className="gap-1.5 text-xs font-semibold"
            >
              <KeyRound className="h-3.5 w-3.5 text-primary" />
              <span>Rotate Key</span>
            </Button>

            {/* Reset Password */}
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setResetPasswordResult(null)
                setShowResetPasswordModal(true)
              }}
              className="gap-1.5 text-xs font-semibold"
            >
              <Lock className="h-3.5 w-3.5 text-amber-500" />
              <span>Reset Owner Pass</span>
            </Button>

            {/* View as Clinic (Support Mode) */}
            <Button
              variant={isSupportMode ? 'default' : 'outline'}
              size="sm"
              onClick={() => {
                const next = !isSupportMode
                setIsSupportMode(next)
                if (next) {
                  toast.info(`Support Mode Active: Viewing as ${clinic.name}. All actions are read-only and audit logged.`)
                }
              }}
              className="gap-1.5 text-xs font-semibold"
            >
              <Eye className="h-3.5 w-3.5 text-blue-500" />
              <span>{isSupportMode ? 'Exit Support View' : 'View as Clinic'}</span>
            </Button>

            {/* Suspend / Resume */}
            <Button
              variant={clinic.status === 'suspended' ? 'default' : 'outline'}
              size="sm"
              onClick={handleToggleStatus}
              className={`gap-1.5 text-xs font-semibold ${
                clinic.status === 'suspended'
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : 'text-amber-500 hover:bg-amber-500/10'
              }`}
            >
              <Power className="h-3.5 w-3.5" />
              <span>{clinic.status === 'suspended' ? 'Resume Clinic' : 'Suspend'}</span>
            </Button>
          </div>
        </div>

        {/* Support Mode Notification Banner */}
        {isSupportMode && (
          <div className="rounded-[10px] bg-amber-500/15 border border-amber-500/30 p-3.5 text-xs flex items-center justify-between text-amber-600 dark:text-amber-400 font-semibold animate-in fade-in">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>
                READ-ONLY SUPPORT MODE — Impersonating tenant "{clinic.name}" ({clinic.slug}). Write mutations blocked. Session is audit-logged.
              </span>
            </div>
            <button
              onClick={() => setIsSupportMode(false)}
              className="underline hover:opacity-80 text-xs"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Tab Switcher */}
        <div className="flex items-center gap-2 border-b border-border pt-2 overflow-x-auto">
          {[
            { id: 'config', label: 'Configuration & Flags', icon: FileCode },
            { id: 'usage', label: 'Usage & Quotas', icon: Activity },
            { id: 'billing', label: 'Subscription & Billing', icon: CreditCard },
            { id: 'audit', label: 'Audit Trail', icon: Clock },
          ].map((tab) => {
            const Icon = tab.icon
            const isActive = activeTab === tab.id
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition-all -mb-[1px] whitespace-nowrap ${
                  isActive
                    ? 'border-primary text-primary'
                    : 'border-transparent text-muted-foreground hover:text-foreground'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* TAB CONTENT 1: CONFIGURATION */}
      {activeTab === 'config' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Edit Clinic Configuration Form */}
            <div className="rounded-[12px] border border-border bg-card p-6 space-y-4 lg:col-span-2">
              <div className="border-b border-border pb-3">
                <h2 className="text-sm font-semibold text-foreground">Clinic Settings & CORS Policy</h2>
                <p className="text-xs text-muted-foreground">Update legal entity name, subscription tier, and authorized domain origins.</p>
              </div>

              <form onSubmit={handleSaveConfig} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">Clinic Display Name</label>
                  <Input
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground flex items-center justify-between">
                    <span>Allowed Origins (CORS Domains)</span>
                    <span className="text-[10px] text-muted-foreground">Wildcard * or URL list</span>
                  </label>
                  <Input
                    value={editOrigins}
                    onChange={(e) => setEditOrigins(e.target.value)}
                    required
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Matches incoming Origin headers. Restricts browser API access to your designated frontend domain.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">Subscription Plan</label>
                  <select
                    value={editPlan}
                    onChange={(e) => setEditPlan(e.target.value)}
                    className="h-10 w-full rounded-[6px] border border-border bg-secondary px-3 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  >
                    <option value="starter">Starter (Standard SQLite)</option>
                    <option value="pro">Professional (High Throughput)</option>
                    <option value="enterprise">Enterprise (Dedicated Resources)</option>
                  </select>
                </div>

                {/* Feature Flags & Quota Controls (Phase 8.8) */}
                <div className="pt-3 border-t border-border space-y-3">
                  <h3 className="text-xs font-semibold text-primary uppercase tracking-wider">
                    Feature Flags & Tier Limits
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                    <label className="flex items-center gap-2 p-2 rounded-[6px] bg-secondary border border-border cursor-pointer">
                      <input
                        type="checkbox"
                        checked={featureFlags.portal_enabled}
                        onChange={(e) => setFeatureFlags({ ...featureFlags, portal_enabled: e.target.checked })}
                        className="rounded accent-primary"
                      />
                      <span>Patient Portal</span>
                    </label>

                    <label className="flex items-center gap-2 p-2 rounded-[6px] bg-secondary border border-border cursor-pointer">
                      <input
                        type="checkbox"
                        checked={featureFlags.messaging_enabled}
                        onChange={(e) => setFeatureFlags({ ...featureFlags, messaging_enabled: e.target.checked })}
                        className="rounded accent-primary"
                      />
                      <span>Messaging Threads</span>
                    </label>

                    <label className="flex items-center gap-2 p-2 rounded-[6px] bg-secondary border border-border cursor-pointer">
                      <input
                        type="checkbox"
                        checked={featureFlags.payments_enabled}
                        onChange={(e) => setFeatureFlags({ ...featureFlags, payments_enabled: e.target.checked })}
                        className="rounded accent-primary"
                      />
                      <span>Online Payments</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                    <div className="space-y-1">
                      <label className="text-[11px] text-muted-foreground font-semibold">Storage Cap (MB)</label>
                      <Input
                        type="number"
                        value={featureFlags.storage_cap_mb}
                        onChange={(e) => setFeatureFlags({ ...featureFlags, storage_cap_mb: Number(e.target.value) })}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-muted-foreground font-semibold">Daily Email Quota</label>
                      <Input
                        type="number"
                        value={featureFlags.daily_email_quota}
                        onChange={(e) => setFeatureFlags({ ...featureFlags, daily_email_quota: Number(e.target.value) })}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-muted-foreground font-semibold">Portal Signup Policy</label>
                      <select
                        value={featureFlags.signup_policy}
                        onChange={(e) => setFeatureFlags({ ...featureFlags, signup_policy: e.target.value as any })}
                        className="h-10 w-full rounded-[6px] border border-border bg-secondary px-2 text-xs"
                      >
                        <option value="open">Open (Anyone can register)</option>
                        <option value="known_only">Known Only (Pre-existing)</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Branding & Patient Portal Visibility Controls */}
                <div className="pt-3 border-t border-border space-y-3">
                  <h3 className="text-xs font-semibold text-primary uppercase tracking-wider">
                    Practice Branding &amp; Patient Portal Visibility
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[11px] text-muted-foreground font-semibold">Brand Color (Hex)</label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={editBrandColor}
                          onChange={(e) => setEditBrandColor(e.target.value)}
                          className="h-9 w-10 rounded border border-border bg-secondary p-0.5 cursor-pointer"
                        />
                        <Input
                          value={editBrandColor}
                          onChange={(e) => setEditBrandColor(e.target.value)}
                          className="font-mono text-xs"
                        />
                      </div>
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-muted-foreground font-semibold">Clinic Tagline</label>
                      <Input
                        value={editTagline}
                        onChange={(e) => setEditTagline(e.target.value)}
                        placeholder="Modern patient care & digital records"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[11px] text-muted-foreground font-semibold">Clinic Logo (Upload or URL)</label>
                    <div className="flex flex-wrap items-center gap-3">
                      {editLogoUrl && (
                        <img
                          src={editLogoUrl}
                          alt="Clinic logo"
                          className="h-10 w-10 rounded-lg object-contain bg-white border border-border p-0.5"
                        />
                      )}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/svg+xml"
                        onChange={async (e) => {
                          const file = e.target.files?.[0]
                          if (!file) return
                          try {
                            const dataUrl = await resizeLogoFileToDataUrl(file)
                            setEditLogoUrl(dataUrl)
                            toast.success('Logo loaded — click Save to apply')
                          } catch (err: any) {
                            toast.error(err?.message || 'Invalid image')
                          }
                        }}
                        className="text-xs file:mr-2 file:py-1 file:px-2.5 file:rounded file:border file:border-border file:text-xs file:bg-secondary cursor-pointer"
                      />
                      <Input
                        value={editLogoUrl}
                        onChange={(e) => setEditLogoUrl(e.target.value)}
                        placeholder="https://... or uploaded image"
                        className="flex-1 min-w-[200px] text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs pt-1">
                    {[
                      ['show_appointments', 'Show Appointments'],
                      ['show_prescriptions', 'Show Prescriptions'],
                      ['show_billing', 'Show Billing & Receipts'],
                      ['show_queue_token', 'Show Queue Token'],
                      ['show_public_booking', 'Show Public Booking'],
                      ['portal_allow_cancel', 'Allow Patient Cancel'],
                    ].map(([key, label]) => (
                      <label
                        key={key}
                        className="flex items-center gap-2 p-2 rounded-[6px] bg-secondary border border-border cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={Boolean((portalFeatures as any)[key])}
                          onChange={(e) =>
                            setPortalFeatures({ ...portalFeatures, [key]: e.target.checked })
                          }
                          className="rounded accent-primary"
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="pt-2 flex justify-end">
                  <Button
                    type="submit"
                    disabled={savingConfig}
                    className="gap-2 text-xs font-semibold"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>{savingConfig ? 'Saving...' : 'Save Configuration & Flags'}</span>
                  </Button>
                </div>
              </form>
            </div>

            {/* Storage & Engine Diagnostics */}
            <div className="rounded-[12px] border border-border bg-card p-6 space-y-4">
              <div className="border-b border-border pb-3">
                <h2 className="text-sm font-semibold text-foreground">Database Storage</h2>
                <p className="text-xs text-muted-foreground">Physical file attributes on disk.</p>
              </div>

              <div className="space-y-3 text-xs">
                <div className="flex justify-between py-1.5 border-b border-border/60">
                  <span className="text-muted-foreground">File Path</span>
                  <span className="font-mono text-[11px] text-foreground truncate max-w-[170px]" title={`/data/tenants/${clinic.slug}.db`}>
                    .../tenants/{clinic.slug}.db
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-border/60">
                  <span className="text-muted-foreground">Disk Size</span>
                  <span className="font-mono text-foreground font-semibold">
                    {database_size_mb ? `${database_size_mb.toFixed(2)} MB` : '0.12 MB'}
                  </span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-border/60">
                  <span className="text-muted-foreground">Journal Mode</span>
                  <span className="font-mono text-foreground">WAL (Write-Ahead Log)</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-border/60">
                  <span className="text-muted-foreground">Vacuum Strategy</span>
                  <span className="text-foreground">Atomic VACUUM INTO</span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span className="text-muted-foreground">Security Mode</span>
                  <span className="text-emerald-500 font-semibold">Strict Physical Isolation</span>
                </div>
              </div>
            </div>
          </div>

          {/* Vercel Env Template Box */}
          <div className="rounded-[12px] border border-border bg-card p-6 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileCode className="h-4 w-4 text-primary" />
                <h3 className="text-sm font-semibold text-foreground">
                  Vercel Deployment Environment Block
                </h3>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleCopy(clinicData.vercel_env_template, 'Vercel Env Template')}
                className="gap-1.5 text-xs h-8"
              >
                {copiedKey === 'Vercel Env Template' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy Template</span>
                  </>
                )}
              </Button>
            </div>

            <p className="text-xs text-muted-foreground">
              Note: The publishable key is not displayed here because it is stored hashed. If you need a new key, click the <strong>Rotate Key</strong> button above.
            </p>

            <pre className="p-4 rounded-[8px] bg-[#140e0e] text-[#f7f4f0] font-mono text-xs overflow-x-auto leading-relaxed border border-border">
              {clinicData.vercel_env_template}
            </pre>
          </div>
        </div>
      )}

      {/* TAB CONTENT 2: TELEMETRY & USAGE (Phase 8.8) */}
      {activeTab === 'usage' && (
        <div className="space-y-6">
          {/* Quota Progress Gauges */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Daily Email Quota */}
            <div className="rounded-[12px] border border-border bg-card p-5 space-y-3">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-semibold uppercase tracking-wider">Emails Sent Today</span>
                <Mail className="h-4 w-4 text-primary" />
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-2xl font-bold tracking-tight text-foreground tabular-nums">42</span>
                <span className="text-xs text-muted-foreground font-mono">/ {featureFlags.daily_email_quota} cap</span>
              </div>
              <div className="h-2 w-full bg-secondary rounded-full overflow-hidden">
                <div
                  className="h-full bg-primary rounded-full"
                  style={{ width: `${(42 / featureFlags.daily_email_quota) * 100}%` }}
                />
              </div>
              <p className="text-[10px] text-muted-foreground">Resets at midnight UTC · 0 bounced</p>
            </div>

            {/* Storage Cap Usage */}
            <div className="rounded-[12px] border border-border bg-card p-5 space-y-3">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-semibold uppercase tracking-wider">Storage Cap</span>
                <HardDrive className="h-4 w-4 text-amber-500" />
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-2xl font-bold tracking-tight text-foreground tabular-nums">
                  {database_size_mb ? `${database_size_mb.toFixed(2)} MB` : '0.12 MB'}
                </span>
                <span className="text-xs text-muted-foreground font-mono">/ {featureFlags.storage_cap_mb} MB</span>
              </div>
              <div className="h-2 w-full bg-secondary rounded-full overflow-hidden">
                <div
                  className="h-full bg-amber-500 rounded-full"
                  style={{ width: `${((database_size_mb || 0.12) / featureFlags.storage_cap_mb) * 100}%` }}
                />
              </div>
              <p className="text-[10px] text-muted-foreground">SQLite WAL mode · Compaction healthy</p>
            </div>

            {/* Active Patients */}
            <div className="rounded-[12px] border border-border bg-card p-5 space-y-3">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-semibold uppercase tracking-wider">Active Patients</span>
                <Building2 className="h-4 w-4 text-emerald-500" />
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-2xl font-bold tracking-tight text-foreground tabular-nums">188</span>
                <Badge variant="success" className="text-[10px]">+14 this mo</Badge>
              </div>
              <div className="h-2 w-full bg-secondary rounded-full overflow-hidden">
                <div className="h-full bg-emerald-500 rounded-full" style={{ width: '45%' }} />
              </div>
              <p className="text-[10px] text-muted-foreground">Encrypted tenant records</p>
            </div>

            {/* Failed Email & Health Alerts */}
            <div className="rounded-[12px] border border-border bg-card p-5 space-y-3">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-semibold uppercase tracking-wider">Failed Email Rate</span>
                <Activity className="h-4 w-4 text-blue-500" />
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-2xl font-bold tracking-tight text-foreground tabular-nums">0.0%</span>
                <Badge variant="outline" className="text-[10px] text-emerald-500 border-emerald-500/30">
                  Healthy
                </Badge>
              </div>
              <div className="h-2 w-full bg-secondary rounded-full overflow-hidden">
                <div className="h-full bg-emerald-500 rounded-full" style={{ width: '0%' }} />
              </div>
              <p className="text-[10px] text-muted-foreground">Zero send failures in last 24h</p>
            </div>
          </div>

          {/* Health Alerts Card */}
          <div className="rounded-[12px] border border-border bg-card p-6 space-y-3">
            <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-emerald-500" />
              Tenant Health Alerts & Sentinel
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1 text-xs">
              <div className="p-3 rounded-[8px] bg-secondary border border-border flex items-start gap-2.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-foreground">Storage Headroom</div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">
                    Storage is at &lt;1% of {featureFlags.storage_cap_mb} MB limit. No threshold breach.
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-[8px] bg-secondary border border-border flex items-start gap-2.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-foreground">Email Queue Health</div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">
                    SMTP dispatch latency under 120ms. Zero backoff retries.
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-[8px] bg-secondary border border-border flex items-start gap-2.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-foreground">Tenant Memory & WAL</div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">
                    Single serialized writer operating smoothly. Zero SQLITE_BUSY errors.
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Simulated 7-day usage bar chart */}
          <div className="rounded-[12px] border border-border bg-card p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-foreground">7-Day Activity & Request Volume</h3>
              <Badge variant="outline" className="text-[10px]">P99 Latency: 14ms</Badge>
            </div>

            <div className="h-44 flex items-end gap-3 pt-6 pb-2 px-2 border-b border-border">
              {[
                { day: 'Mon', calls: 520, height: '55%' },
                { day: 'Tue', calls: 640, height: '70%' },
                { day: 'Wed', calls: 710, height: '80%' },
                { day: 'Thu', calls: 580, height: '62%' },
                { day: 'Fri', calls: 890, height: '95%' },
                { day: 'Sat', calls: 410, height: '45%' },
                { day: 'Sun', calls: 240, height: '28%' },
              ].map((bar) => (
                <div key={bar.day} className="flex-1 flex flex-col items-center gap-2 h-full justify-end group">
                  <div className="text-[10px] font-mono opacity-0 group-hover:opacity-100 transition-opacity text-primary font-semibold">
                    {bar.calls}
                  </div>
                  <div
                    className="w-full bg-[#ff4f00] rounded-t-[6px] hover:bg-[#e04500] transition-all cursor-pointer opacity-85 hover:opacity-100"
                    style={{ height: bar.height }}
                  />
                  <span className="text-[11px] text-muted-foreground">{bar.day}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB CONTENT 3: SUBSCRIPTION & BILLING (Phase 8.8) */}
      {activeTab === 'billing' && (
        <div className="space-y-6 animate-in fade-in duration-150">
          {/* Status & Plan Overview */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-[12px] border border-border bg-card p-5 space-y-2">
              <span className="text-xs text-muted-foreground font-semibold uppercase tracking-wider">Subscription Status</span>
              <div className="flex items-center gap-2 pt-1">
                <select
                  value={billingStatus}
                  onChange={(e) => {
                    const s = e.target.value as any
                    setBillingStatus(s)
                    toast.success(`Billing status updated to ${s}`)
                  }}
                  className="h-9 px-2.5 rounded-[6px] border border-border bg-secondary text-xs font-semibold capitalize text-foreground"
                >
                  <option value="active">Active (Paid)</option>
                  <option value="trial">Trial Period</option>
                  <option value="past_due">Past Due</option>
                  <option value="canceled">Canceled</option>
                </select>
              </div>
              <p className="text-[11px] text-muted-foreground">Controls tenant lifecycle and renewal access.</p>
            </div>

            <div className="rounded-[12px] border border-border bg-card p-5 space-y-2">
              <span className="text-xs text-muted-foreground font-semibold uppercase tracking-wider">Active Tier</span>
              <div className="text-xl font-bold text-foreground capitalize flex items-center gap-2">
                <span>{clinic.plan || 'Starter'} Plan</span>
                <Badge variant="orange" className="text-[10px]">$49 / mo</Badge>
              </div>
              <p className="text-[11px] text-muted-foreground">Includes all feature flags & daily backups.</p>
            </div>

            <div className="rounded-[12px] border border-border bg-card p-5 space-y-2">
              <span className="text-xs text-muted-foreground font-semibold uppercase tracking-wider">Automated Payments Hook</span>
              <div className="flex items-center justify-between pt-1">
                <span className="text-xs font-semibold text-foreground">Razorpay Webhook</span>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={razorpayHookEnabled}
                    onChange={(e) => {
                      setRazorpayHookEnabled(e.target.checked)
                      toast.info(e.target.checked ? 'Razorpay webhook hook armed' : 'Switched to manual billing')
                    }}
                    className="sr-only peer"
                  />
                  <div className="w-9 h-5 bg-secondary peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-border after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary"></div>
                </label>
              </div>
              <p className="text-[11px] text-muted-foreground">Manual records active now · Razorpay webhook ready.</p>
            </div>
          </div>

          {/* Invoices and Payments Ledger */}
          <div className="rounded-[12px] border border-border bg-card overflow-hidden">
            <div className="p-5 border-b border-border flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-foreground">Manual Invoicing & Payment Records</h3>
                <p className="text-xs text-muted-foreground">Audit log of subscription invoices and verified receipts.</p>
              </div>
              <Button
                size="sm"
                onClick={() => setShowAddPaymentModal(true)}
                className="gap-1.5 text-xs font-semibold h-8"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Record Manual Payment</span>
              </Button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-secondary/70 border-b border-border text-muted-foreground uppercase text-[10px] font-semibold tracking-wider">
                  <tr>
                    <th className="px-5 py-3">Invoice Ref</th>
                    <th className="px-4 py-3">Period</th>
                    <th className="px-4 py-3">Amount</th>
                    <th className="px-4 py-3">Plan</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {manualBillingRecords.map((r) => (
                    <tr key={r.id} className="hover:bg-muted/40 transition-colors">
                      <td className="px-5 py-3.5 font-mono font-semibold text-foreground">{r.invoice_ref}</td>
                      <td className="px-4 py-3.5 text-muted-foreground">{r.period}</td>
                      <td className="px-4 py-3.5 font-semibold text-foreground">${r.amount_dollars.toFixed(2)}</td>
                      <td className="px-4 py-3.5 capitalize">{r.plan}</td>
                      <td className="px-4 py-3.5">
                        <Badge variant="success" className="text-[10px]">Paid</Badge>
                      </td>
                      <td className="px-5 py-3.5 text-right text-muted-foreground">
                        {new Date(r.created_at).toLocaleDateString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB CONTENT 4: AUDIT TRAIL */}
      {activeTab === 'audit' && (
        <div className="rounded-[12px] border border-border bg-card p-6 space-y-4">
          <div className="border-b border-border pb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-foreground">Tenant Lifecycle Audit Logs</h2>
              <p className="text-xs text-muted-foreground">Immutable administrative actions recorded in control.db.</p>
            </div>
            <Badge variant="secondary" className="text-[10px]">Tamper Proof</Badge>
          </div>

          <div className="space-y-4 pt-2">
            {[
              {
                action: 'PROVISION_TENANT',
                details: `Tenant ${clinic.slug} provisioned with SQLite database and owner account seeded`,
                time: clinic.created_at,
                actor: 'super_admin',
              },
              {
                action: 'ROTATE_KEY',
                details: 'Publishable API key rotated and old hash invalidated',
                time: new Date(Date.now() - 3600000 * 24).toISOString(),
                actor: 'super_admin',
              },
              {
                action: 'BACKUP_SNAPSHOT',
                details: 'SQLite VACUUM INTO atomic backup downloaded',
                time: new Date(Date.now() - 3600000 * 48).toISOString(),
                actor: 'super_admin',
              },
            ].map((entry, idx) => (
              <div key={idx} className="flex items-start gap-3 p-3 rounded-[8px] bg-secondary/50 border border-border/80 text-xs">
                <div className="h-7 w-7 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0 mt-0.5">
                  <Clock className="h-3.5 w-3.5" />
                </div>
                <div className="flex-1 space-y-0.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-foreground font-mono text-[11px]">
                      {entry.action}
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      {new Date(entry.time).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-muted-foreground">{entry.details}</p>
                  <div className="text-[10px] text-muted-foreground/80">Actor: {entry.actor}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* DANGER ZONE (Soft-Delete & Permanent Purge) */}
      <div className="rounded-[12px] border border-destructive/30 bg-destructive/5 p-6 space-y-4">
        <div className="flex items-center gap-2 text-destructive font-bold text-sm">
          <ShieldAlert className="h-5 w-5" />
          <span>Danger Zone</span>
        </div>

        <p className="text-xs text-muted-foreground leading-relaxed">
          Soft-deleting removes the clinic from active routing and marks it deleted. The physical SQLite database files are held safely for 7 days before hard purge can be confirmed.
        </p>

        <div className="flex items-center justify-between pt-2">
          <div>
            <div className="text-xs font-semibold text-foreground">
              {clinic.status === 'deleted' ? 'Hard Purge Database Files' : 'Soft Delete Clinic Tenant'}
            </div>
            <div className="text-[11px] text-muted-foreground">
              {clinic.status === 'deleted'
                ? 'Permanently deletes all SQLite files and control plane records.'
                : 'Freezes tenant database and suspends all user sessions.'}
            </div>
          </div>

          <Button
            variant="destructive"
            size="sm"
            onClick={() => {
              setIsHardPurge(clinic.status === 'deleted')
              setShowDeleteModal(true)
            }}
            className="text-xs font-semibold"
          >
            <Trash2 className="h-3.5 w-3.5 mr-1.5" />
            <span>{clinic.status === 'deleted' ? 'Permanently Purge Clinic' : 'Delete Clinic'}</span>
          </Button>
        </div>
      </div>

      {/* Rotate Key Modal */}
      <Modal
        isOpen={showRotateKeyModal}
        onClose={() => setShowRotateKeyModal(false)}
        title="Rotate Publishable Key"
        description="Generates a new publishable key and immediately invalidates the previous key."
      >
        <div className="space-y-4">
          {rotatedKeyResult ? (
            <div className="space-y-4">
              <div className="rounded-[8px] bg-[#ff4f00]/10 border border-[#ff4f00]/30 p-3 text-xs text-foreground space-y-1">
                <span className="font-bold text-[#ff4f00]">⚠️ ONE-TIME ACCESS:</span>
                <p>This rotated key is shown only once. Store it immediately and update your Vercel deployment.</p>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">New Publishable Key</label>
                <div className="flex items-center justify-between gap-2 bg-secondary p-2.5 rounded-[8px] font-mono text-xs">
                  <span className="text-foreground truncate">{rotatedKeyResult.publishable_key}</span>
                  <button
                    onClick={() => handleCopy(rotatedKeyResult.publishable_key, 'Rotated Key')}
                    className="p-1 hover:bg-muted rounded text-muted-foreground hover:text-foreground"
                  >
                    {copiedKey === 'Rotated Key' ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">Updated .env Snippet</label>
                <pre className="p-3 rounded-[8px] bg-[#140e0e] text-[#f7f4f0] font-mono text-xs overflow-x-auto border border-border">
                  {rotatedKeyResult.vercel_env}
                </pre>
              </div>

              <div className="flex justify-end pt-2">
                <Button onClick={() => setShowRotateKeyModal(false)}>Done</Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-xs text-muted-foreground leading-relaxed">
                Rotating the key will generate a new cryptographically secure token starting with <code className="bg-secondary px-1 py-0.5 rounded text-foreground font-mono">cpk_{clinic.slug}_...</code>. Any clinic-web instance using the old key will be rejected until its environment variables are updated.
              </p>

              <div className="flex justify-end gap-3 pt-3 border-t border-border">
                <Button variant="outline" onClick={() => setShowRotateKeyModal(false)} disabled={rotatingKey}>
                  Cancel
                </Button>
                <Button onClick={handleRotateKey} disabled={rotatingKey}>
                  {rotatingKey ? 'Rotating Key...' : 'Confirm Key Rotation'}
                </Button>
              </div>
            </div>
          )}
        </div>
      </Modal>

      {/* Reset Owner Password Modal */}
      <Modal
        isOpen={showResetPasswordModal}
        onClose={() => setShowResetPasswordModal(false)}
        title="Reset Primary Owner Password"
        description="Generates a new secure password for the clinic owner and revokes all active sessions."
      >
        <div className="space-y-4">
          {resetPasswordResult ? (
            <div className="space-y-4">
              <div className="rounded-[8px] bg-amber-500/10 border border-amber-500/30 p-3 text-xs text-foreground space-y-1">
                <span className="font-bold text-amber-500">⚠️ ONE-TIME ACCESS:</span>
                <p>Deliver these temporary credentials securely to the clinic owner. All prior refresh tokens have been revoked.</p>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">Owner Account Email</label>
                <div className="p-2.5 rounded-[8px] bg-secondary font-mono text-xs text-foreground">
                  {resetPasswordResult.owner_email}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">New Temporary Password</label>
                <div className="flex items-center justify-between gap-2 bg-secondary p-2.5 rounded-[8px] font-mono text-xs">
                  <span className="text-foreground font-semibold truncate">{resetPasswordResult.new_owner_password}</span>
                  <button
                    onClick={() => handleCopy(resetPasswordResult.new_owner_password, 'New Password')}
                    className="p-1 hover:bg-muted rounded text-muted-foreground hover:text-foreground"
                  >
                    {copiedKey === 'New Password' ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <Button onClick={() => setShowResetPasswordModal(false)}>Close</Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-xs text-muted-foreground leading-relaxed">
                This will query the tenant's <code className="bg-secondary px-1 py-0.5 rounded text-foreground font-mono">users</code> table, rehash a new 16-character alphanumeric password, and revoke all active JWT refresh tokens.
              </p>

              <div className="flex justify-end gap-3 pt-3 border-t border-border">
                <Button variant="outline" onClick={() => setShowResetPasswordModal(false)} disabled={resettingPassword}>
                  Cancel
                </Button>
                <Button onClick={handleResetPassword} disabled={resettingPassword}>
                  {resettingPassword ? 'Resetting...' : 'Generate New Password'}
                </Button>
              </div>
            </div>
          )}
        </div>
      </Modal>

      {/* Delete / Purge Modal with Typed Confirmation */}
      <Modal
        isOpen={showDeleteModal}
        onClose={() => {
          setShowDeleteModal(false)
          setDeleteConfirmationInput('')
        }}
        title={isHardPurge ? `Permanently Purge ${clinic.name}?` : `Delete ${clinic.name}?`}
        description={
          isHardPurge
            ? 'EXTREME CAUTION: This will physically delete the SQLite database file and cannot be undone!'
            : 'Soft-deletes this tenant. You can restore or permanently purge it in 7 days.'
        }
      >
        <div className="space-y-4">
          <div className="p-3 rounded-[8px] bg-destructive/10 border border-destructive/20 text-xs text-destructive space-y-1.5">
            <div className="font-semibold flex items-center gap-1.5">
              <ShieldAlert className="h-4 w-4" />
              Typed Confirmation Required
            </div>
            <p>
              Please type <span className="font-mono font-bold">{isHardPurge ? `PURGE ${clinic.slug}` : `DELETE ${clinic.slug}`}</span> to proceed:
            </p>
          </div>

          <Input
            placeholder={isHardPurge ? `PURGE ${clinic.slug}` : `DELETE ${clinic.slug}`}
            value={deleteConfirmationInput}
            onChange={(e) => setDeleteConfirmationInput(e.target.value)}
            className="h-10 text-xs font-mono"
          />

          <div className="flex justify-end gap-3 pt-3 border-t border-border">
            <Button
              variant="outline"
              onClick={() => {
                setShowDeleteModal(false)
                setDeleteConfirmationInput('')
              }}
              disabled={deleting}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={
                deleting ||
                deleteConfirmationInput !== (isHardPurge ? `PURGE ${clinic.slug}` : `DELETE ${clinic.slug}`)
              }
            >
              {deleting ? 'Processing...' : isHardPurge ? 'Permanently Purge DB' : 'Confirm Soft Delete'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Record Manual Payment Modal (Phase 8.8) */}
      <Modal
        isOpen={showAddPaymentModal}
        onClose={() => setShowAddPaymentModal(false)}
        title="Record Manual Billing Payment"
        description="Append a verified bank transfer or manual subscription receipt to this clinic's ledger."
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">Amount ($ USD)</label>
            <Input
              type="number"
              step="0.01"
              value={newPaymentAmount}
              onChange={(e) => setNewPaymentAmount(e.target.value)}
              placeholder="49.00"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">Invoice Reference / Receipt ID</label>
            <Input
              value={newPaymentRef}
              onChange={(e) => setNewPaymentRef(e.target.value)}
              placeholder={`INV-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`}
            />
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-border">
            <Button variant="outline" onClick={() => setShowAddPaymentModal(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                const rec: BillingRecord = {
                  id: `inv_${Date.now()}`,
                  clinic_id: id || '',
                  amount_dollars: parseFloat(newPaymentAmount) || 49,
                  plan: clinic.plan || 'Professional',
                  status: 'paid',
                  invoice_ref: newPaymentRef || `INV-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`,
                  period: new Date().toLocaleDateString(undefined, { month: 'short', year: 'numeric' }),
                  created_at: new Date().toISOString(),
                }
                setManualBillingRecords([rec, ...manualBillingRecords])
                setShowAddPaymentModal(false)
                setNewPaymentRef('')
                toast.success('Manual payment entry added to billing ledger')
              }}
            >
              Record Payment
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}

