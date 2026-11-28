import React, { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Building2,
  Key,
  ShieldAlert,
  Copy,
  Check,
  ArrowRight,
  ArrowLeft,
  Sparkles,
  ExternalLink,
  Lock,
  Mail,
  User,
  Phone,
  MapPin,
  Palette,
  Globe,
  Terminal,
  CheckCircle2,
  FileCode,
  Rocket
} from 'lucide-react'
import { adminApi, API_URL, type CreateClinicPayload, type CreateClinicResult, ApiError } from '@/lib/api'
import { resizeLogoFileToDataUrl } from '@/lib/imageUpload'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { toast } from 'sonner'

export const OnboardClinic: React.FC = () => {
  const navigate = useNavigate()
  const [step, setStep] = useState<number>(1)
  const [loading, setLoading] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)

  // Form Fields
  const [formData, setFormData] = useState<CreateClinicPayload>({
    name: '',
    slug: '',
    doctor_name: '',
    speciality: '',
    clinic_phone: '',
    clinic_email: '',
    clinic_address: '',
    reg_number: '',
    brand_color: '#ff4f00',
    logo_url: '',
    allowed_origins: '*',
    plan: 'starter',
    owner_name: '',
    owner_email: '',
    turnstile_site_key: '',
    feature_flags: {
      portal_enabled: true,
      messaging_enabled: true,
      payments_enabled: false,
      storage_cap_mb: 1024,
      daily_email_quota: 200,
      signup_policy: 'open',
    },
  })

  // One-Time Result State
  const [provisionResult, setProvisionResult] = useState<CreateClinicResult | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  const handleSlugAutofill = (name: string) => {
    const slugified = name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 30)

    setFormData((prev) => ({
      ...prev,
      name,
      slug: prev.slug === '' || prev.slug === slugified.slice(0, prev.slug.length) ? slugified : prev.slug,
    }))
  }

  const handleCopy = (text: string, label: string) => {
    navigator.clipboard.writeText(text)
    setCopiedKey(label)
    toast.success(`Copied ${label} to clipboard`)
    setTimeout(() => setCopiedKey(null), 2500)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    // Validations
    if (!formData.name.trim() || !formData.slug.trim()) {
      setError('Clinic name and URL slug are strictly required.')
      setStep(1)
      return
    }

    if (!formData.owner_name.trim() || !formData.owner_email.trim()) {
      setError('Owner name and email are required to create the primary user.')
      setStep(4)
      return
    }

    setLoading(true)
    try {
      const res = await adminApi.createClinic(formData)
      setProvisionResult(res)
      toast.success(`Clinic ${formData.name} successfully provisioned!`)
    } catch (err: any) {
      if (err instanceof ApiError) {
        setError(err.message)
      } else {
        setError(err?.message || 'Failed to onboard clinic tenant')
      }
    } finally {
      setLoading(false)
    }
  }

  // Pre-generate full .env file snippet combining backend response and onboarding metadata
  const generateFullEnvBlock = () => {
    if (!provisionResult) return ''
    return `# =========================================================================
# DocEntry Clinic Web Deployment Configuration
# Clinic: ${formData.name} (${formData.slug})
# Generated: ${new Date().toUTCString()}
# =========================================================================

VITE_API_URL=${API_URL}
VITE_CLINIC_ID=${provisionResult.clinic.id}
VITE_CLINIC_KEY=${provisionResult.publishable_key}
VITE_CLINIC_NAME=${formData.name}
VITE_DOCTOR_NAME=${formData.doctor_name || 'Attending Physician'}
VITE_SPECIALITY=${formData.speciality || 'General Medicine'}
VITE_CLINIC_ADDRESS=${formData.clinic_address || 'Clinic Healthcare Center'}
VITE_CLINIC_PHONE=${formData.clinic_phone || '+1 (555) 000-0000'}
VITE_CLINIC_EMAIL=${formData.clinic_email || formData.owner_email}
VITE_LOGO_URL=${formData.logo_url?.startsWith('http') ? formData.logo_url : ''}
VITE_BRAND_COLOR=${formData.brand_color || '#ff4f00'}
VITE_CLINIC_TAGLINE=${formData.tagline || ''}
VITE_REG_NUMBER=${formData.reg_number || 'MED-' + new Date().getFullYear() + '-001'}

# Feature Flags & Portal Controls (Revision 2 / 8.7 & 8.8)
VITE_PORTAL_ENABLED=${formData.feature_flags?.portal_enabled ? 'true' : 'false'}
VITE_ONLINE_BOOKING_ENABLED=true
VITE_TURNSTILE_SITE_KEY=${formData.turnstile_site_key || '0x4AAAAAAAxxxxxx_demo'}
VITE_PORTAL_SIGNUP_POLICY=${formData.feature_flags?.signup_policy || 'open'}
`
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6 animate-in fade-in duration-150">
      {/* If already provisioned, render ONE-TIME Provisioning Panel */}
      {provisionResult ? (
        <div className="space-y-6">
          {/* Success Banner */}
          <div className="rounded-[12px] border border-emerald-500/30 bg-emerald-500/10 p-6 flex items-start gap-4">
            <div className="h-10 w-10 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-foreground">
                Tenant Database Provisioned & Migrated Successfully!
              </h2>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Dedicated SQLite database created at <span className="font-mono text-foreground font-semibold">/data/tenants/{provisionResult.clinic.slug}.db</span> with full schema migration and owner account registration.
              </p>
            </div>
          </div>

          {/* Critical Security Warning */}
          <div className="rounded-[12px] border border-[#ff4f00]/30 bg-[#ff4f00]/10 p-5 space-y-2">
            <div className="flex items-center gap-2 text-sm font-bold text-[#ff4f00]">
              <ShieldAlert className="h-5 w-5" />
              <span>ONE-TIME CREDENTIALS NOTICE</span>
            </div>
            <p className="text-xs text-foreground/90 leading-relaxed">
              For end-to-end security, publishable keys and generated owner passwords are stored as cryptographic SHA-256 / Argon2id hashes. <strong>These credentials cannot be retrieved after leaving this page.</strong> Copy and save them now.
            </p>
            {provisionResult.owner_email_sent ? (
              <p className="text-xs text-emerald-500 font-semibold">
                Owner welcome email with temporary master password was automatically dispatched to {provisionResult.owner.email}.
              </p>
            ) : (
              <p className="text-xs text-amber-500 font-medium">
                Owner email notice: {provisionResult.owner_email_note || 'Email not sent automatically (share the temporary password below manually).'}
              </p>
            )}
          </div>

          {/* Credentials Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Clinic ID */}
            <div className="rounded-[12px] border border-border bg-card p-4 space-y-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Clinic ID
              </span>
              <div className="flex items-center justify-between gap-2 bg-secondary p-2.5 rounded-[8px] font-mono text-xs">
                <span className="text-foreground truncate">{provisionResult.clinic.id}</span>
                <button
                  onClick={() => handleCopy(provisionResult.clinic.id, 'Clinic ID')}
                  className="p-1.5 hover:bg-muted rounded-[6px] text-muted-foreground hover:text-foreground"
                >
                  {copiedKey === 'Clinic ID' ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {/* Publishable Key (ONE TIME) */}
            <div className="rounded-[12px] border border-amber-500/30 bg-card p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-500">
                  Publishable Key (One-Time)
                </span>
                <Badge variant="orange" className="text-[10px]">SHOWN ONCE</Badge>
              </div>
              <div className="flex items-center justify-between gap-2 bg-secondary p-2.5 rounded-[8px] font-mono text-xs">
                <span className="text-foreground font-semibold truncate">{provisionResult.publishable_key}</span>
                <button
                  onClick={() => handleCopy(provisionResult.publishable_key, 'Publishable Key')}
                  className="p-1.5 hover:bg-muted rounded-[6px] text-muted-foreground hover:text-foreground"
                >
                  {copiedKey === 'Publishable Key' ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {/* Owner Email */}
            <div className="rounded-[12px] border border-border bg-card p-4 space-y-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Primary Owner Email
              </span>
              <div className="flex items-center justify-between gap-2 bg-secondary p-2.5 rounded-[8px] font-mono text-xs">
                <span className="text-foreground truncate">{provisionResult.owner.email}</span>
                <button
                  onClick={() => handleCopy(provisionResult.owner.email, 'Owner Email')}
                  className="p-1.5 hover:bg-muted rounded-[6px] text-muted-foreground hover:text-foreground"
                >
                  {copiedKey === 'Owner Email' ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {/* Owner Password (ONE TIME) */}
            <div className="rounded-[12px] border border-amber-500/30 bg-card p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-500">
                  Owner Password (One-Time)
                </span>
                <Badge variant="orange" className="text-[10px]">SHOWN ONCE</Badge>
              </div>
              <div className="flex items-center justify-between gap-2 bg-secondary p-2.5 rounded-[8px] font-mono text-xs">
                <span className="text-foreground font-semibold tracking-wider truncate">
                  {provisionResult.owner.one_time_password}
                </span>
                <button
                  onClick={() => handleCopy(provisionResult.owner.one_time_password, 'Owner Password')}
                  className="p-1.5 hover:bg-muted rounded-[6px] text-muted-foreground hover:text-foreground"
                >
                  {copiedKey === 'Owner Password' ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}
                </button>
              </div>
            </div>
          </div>

          {/* Full Ready-to-Copy .env block */}
          <div className="rounded-[12px] border border-border bg-card p-6 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileCode className="h-4 w-4 text-primary" />
                <h3 className="text-sm font-semibold text-foreground">
                  Ready-to-Copy Vercel Environment Variables (.env)
                </h3>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleCopy(generateFullEnvBlock(), '.env configuration block')}
                className="gap-1.5 text-xs h-8"
              >
                {copiedKey === '.env configuration block' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                    <span>Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy Entire Block</span>
                  </>
                )}
              </Button>
            </div>

            <pre className="p-4 rounded-[8px] bg-[#140e0e] text-[#f7f4f0] font-mono text-xs overflow-x-auto leading-relaxed border border-border">
              {generateFullEnvBlock()}
            </pre>
          </div>

          {/* Step-by-Step Vercel Deployment Instructions */}
          <div className="rounded-[12px] border border-border bg-card p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Rocket className="h-5 w-5 text-[#ff4f00]" />
              <h3 className="text-sm font-semibold text-foreground">
                Step-by-Step Vercel Deployment Guide for this Clinic
              </h3>
            </div>

            <ol className="list-decimal list-inside space-y-3 text-xs text-muted-foreground leading-relaxed pl-1">
              <li>
                <strong className="text-foreground">Import Repository:</strong> Log in to your Vercel Dashboard, click <em>Add New... &gt; Project</em>, and select your <code className="bg-secondary px-1.5 py-0.5 rounded text-foreground">docentry-git</code> GitHub repository.
              </li>
              <li>
                <strong className="text-foreground">Set Root Directory:</strong> Under the project settings, configure the <em>Root Directory</em> to <code className="bg-secondary px-1.5 py-0.5 rounded text-foreground font-mono">clinic-web</code> and framework preset to <code className="bg-secondary px-1.5 py-0.5 rounded text-foreground">Vite</code>.
              </li>
              <li>
                <strong className="text-foreground">Paste Environment Variables:</strong> Under <em>Environment Variables</em>, paste the full configuration block copied above into the key-value box.
              </li>
              <li>
                <strong className="text-foreground">Deploy:</strong> Click <strong>Deploy</strong>. Vercel will build the custom-branded PWA web app in ~45 seconds. The clinic staff can immediately log in using their primary owner credentials!
              </li>
            </ol>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-border">
              <Button
                variant="outline"
                onClick={() => {
                  setProvisionResult(null)
                  setStep(1)
                  setFormData({
                    name: '',
                    slug: '',
                    doctor_name: '',
                    speciality: '',
                    clinic_phone: '',
                    clinic_email: '',
                    clinic_address: '',
                    reg_number: '',
                    brand_color: '#ff4f00',
                    logo_url: '',
                    allowed_origins: '*',
                    plan: 'starter',
                    owner_name: '',
                    owner_email: '',
                  })
                }}
              >
                Onboard Another Clinic
              </Button>
              <Link to={`/clinics/${provisionResult.clinic.id}`}>
                <Button className="gap-2">
                  <span>Go to Clinic Management</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            </div>
          </div>
        </div>
      ) : (
        /* Wizard Multi-Step Form */
        <div className="space-y-6">
          {/* Header */}
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Onboard New Clinic
            </h1>
            <p className="text-xs text-muted-foreground mt-1">
              Provision an isolated SQLite database, generate publishable credentials, and configure clinic branding.
            </p>
          </div>

          {/* Stepper Navigation */}
          <div className="grid grid-cols-4 gap-2">
            {[
              { num: 1, title: 'Clinic Identity' },
              { num: 2, title: 'Branding & Contact' },
              { num: 3, title: 'Access & Plan' },
              { num: 4, title: 'Owner Account' },
            ].map((s) => (
              <button
                key={s.num}
                type="button"
                onClick={() => setStep(s.num)}
                className={`text-left p-3 rounded-[10px] border transition-all ${
                  step === s.num
                    ? 'border-primary bg-primary/10 text-primary font-semibold'
                    : step > s.num
                    ? 'border-border bg-card text-foreground'
                    : 'border-border/60 bg-secondary/40 text-muted-foreground'
                }`}
              >
                <div className="text-[10px] uppercase tracking-wider">Step {s.num}</div>
                <div className="text-xs truncate">{s.title}</div>
              </button>
            ))}
          </div>

          {error && (
            <div className="rounded-[10px] bg-destructive/10 border border-destructive/20 p-4 text-xs text-destructive flex items-center gap-3">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Form Wizard Container */}
          <form onSubmit={handleSubmit} className="rounded-[12px] border border-border bg-card p-6 sm:p-8 space-y-6">
            {/* STEP 1: CLINIC IDENTITY */}
            {step === 1 && (
              <div className="space-y-4 animate-in fade-in duration-150">
                <div className="border-b border-border pb-3">
                  <h2 className="text-sm font-semibold text-foreground">Clinic Identity & Subdomain</h2>
                  <p className="text-xs text-muted-foreground">The public title and unique URL slug identifying this practice.</p>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">Clinic Legal Name *</label>
                  <Input
                    placeholder="e.g. Apex Family Healthcare"
                    value={formData.name}
                    onChange={(e) => handleSlugAutofill(e.target.value)}
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground flex items-center justify-between">
                    <span>Database & URL Slug *</span>
                    <span className="text-[10px] text-muted-foreground font-mono">^[a-z0-9-]+$</span>
                  </label>
                  <div className="relative">
                    <Input
                      placeholder="e.g. apex-family-health"
                      value={formData.slug}
                      onChange={(e) =>
                        setFormData({ ...formData, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })
                      }
                      required
                    />
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Creates tenant database file: <span className="font-mono text-foreground font-medium">/tenants/{formData.slug || 'slug'}.db</span>
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-foreground">Doctor / Practitioner Name</label>
                    <Input
                      placeholder="e.g. Dr. Eleanor Vance"
                      value={formData.doctor_name || ''}
                      onChange={(e) => setFormData({ ...formData, doctor_name: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-foreground">Speciality</label>
                    <Input
                      placeholder="e.g. Family Physician & Pediatrics"
                      value={formData.speciality || ''}
                      onChange={(e) => setFormData({ ...formData, speciality: e.target.value })}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* STEP 2: BRANDING & CONTACT */}
            {step === 2 && (
              <div className="space-y-4 animate-in fade-in duration-150">
                <div className="border-b border-border pb-3">
                  <h2 className="text-sm font-semibold text-foreground">Branding & Patient Contact Details</h2>
                  <p className="text-xs text-muted-foreground">Visual colors for prescription letterheads, SMS headers, and phone numbers.</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-foreground">Clinic Phone Number</label>
                    <Input
                      placeholder="+1 (555) 234-5678"
                      value={formData.clinic_phone || ''}
                      onChange={(e) => setFormData({ ...formData, clinic_phone: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-foreground">Clinic Email</label>
                    <Input
                      type="email"
                      placeholder="care@apexhealth.com"
                      value={formData.clinic_email || ''}
                      onChange={(e) => setFormData({ ...formData, clinic_email: e.target.value })}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">Physical Clinic Address</label>
                  <Input
                    placeholder="450 Health Parkway, Suite 200, Boston MA"
                    value={formData.clinic_address || ''}
                    onChange={(e) => setFormData({ ...formData, clinic_address: e.target.value })}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-foreground">Doctor Registration / License #</label>
                    <Input
                      placeholder="MED-2026-8941"
                      value={formData.reg_number || ''}
                      onChange={(e) => setFormData({ ...formData, reg_number: e.target.value })}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-foreground">Brand Color Accent (Hex)</label>
                    <div className="flex items-center gap-3">
                      <input
                        type="color"
                        value={formData.brand_color || '#ff4f00'}
                        onChange={(e) => setFormData({ ...formData, brand_color: e.target.value })}
                        className="h-10 w-12 rounded-[6px] border border-border cursor-pointer bg-secondary p-1"
                      />
                      <Input
                        value={formData.brand_color || '#ff4f00'}
                        onChange={(e) => setFormData({ ...formData, brand_color: e.target.value })}
                        className="font-mono text-xs uppercase"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">Clinic Tagline (Displayed on Login &amp; Portal)</label>
                  <Input
                    placeholder="Compassionate primary care & instant digital records"
                    value={formData.tagline || ''}
                    onChange={(e) => setFormData({ ...formData, tagline: e.target.value })}
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-semibold text-foreground">Clinic Logo (Upload Image or Paste URL)</label>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                    {formData.logo_url && (
                      <img
                        src={formData.logo_url}
                        alt="Logo preview"
                        className="h-12 w-12 rounded-lg object-contain bg-white border border-border p-1 shrink-0"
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
                          setFormData({ ...formData, logo_url: dataUrl })
                          toast.success('Logo uploaded and optimized')
                        } catch (err: any) {
                          toast.error(err?.message || 'Failed to read logo file')
                        }
                      }}
                      className="text-xs file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-border file:text-xs file:font-semibold file:bg-secondary file:text-foreground hover:file:bg-muted cursor-pointer"
                    />
                  </div>
                  <Input
                    placeholder="Or paste an https:// logo URL"
                    value={formData.logo_url || ''}
                    onChange={(e) => setFormData({ ...formData, logo_url: e.target.value })}
                  />
                </div>
              </div>
            )}

            {/* STEP 3: INFRASTRUCTURE & ACCESS */}
            {step === 3 && (
              <div className="space-y-4 animate-in fade-in duration-150">
                <div className="border-b border-border pb-3">
                  <h2 className="text-sm font-semibold text-foreground">Access Boundaries & Subscription Tier</h2>
                  <p className="text-xs text-muted-foreground">CORS origin domain filters and SLA tier for this practice.</p>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground flex items-center justify-between">
                    <span>Allowed Origins / Domain *</span>
                    <span className="text-[10px] text-muted-foreground">Wildcard * or comma-separated</span>
                  </label>
                  <Input
                    placeholder="e.g. https://apex.vercel.app, https://apexhealth.com, *"
                    value={formData.allowed_origins || '*'}
                    onChange={(e) => setFormData({ ...formData, allowed_origins: e.target.value })}
                    required
                  />
                  <p className="text-[11px] text-muted-foreground">
                    Origin header check applied on all protected endpoints during browser requests.
                  </p>
                </div>

                <div className="space-y-2 pt-2">
                  <label className="text-xs font-semibold text-foreground">Select Subscription Plan</label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {[
                      { id: 'starter', name: 'Starter', desc: 'Up to 2 staff, standard SQLite' },
                      { id: 'pro', name: 'Professional', desc: 'Unlimited staff, automated backups' },
                      { id: 'enterprise', name: 'Enterprise', desc: 'Custom domains & dedicated cluster' },
                    ].map((plan) => (
                      <div
                        key={plan.id}
                        onClick={() => setFormData({ ...formData, plan: plan.id })}
                        className={`p-4 rounded-[10px] border cursor-pointer transition-all ${
                          formData.plan === plan.id
                            ? 'border-primary bg-primary/10 shadow-xs'
                            : 'border-border bg-secondary/40 hover:bg-muted/40'
                        }`}
                      >
                        <div className="font-semibold text-xs text-foreground capitalize">{plan.name}</div>
                        <div className="text-[11px] text-muted-foreground mt-1">{plan.desc}</div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Feature Flags & Tier Limits (Phase 8.8 Additions) */}
                <div className="pt-3 border-t border-border space-y-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-primary">
                    Feature Flags & Tier Limits (8.8 Additions)
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="flex items-center gap-2 p-2.5 rounded-[8px] bg-secondary border border-border text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formData.feature_flags?.portal_enabled}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            feature_flags: {
                              ...formData.feature_flags!,
                              portal_enabled: e.target.checked,
                            },
                          })
                        }
                        className="rounded accent-primary"
                      />
                      <span className="font-medium text-foreground">Patient Portal</span>
                    </label>

                    <label className="flex items-center gap-2 p-2.5 rounded-[8px] bg-secondary border border-border text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formData.feature_flags?.messaging_enabled}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            feature_flags: {
                              ...formData.feature_flags!,
                              messaging_enabled: e.target.checked,
                            },
                          })
                        }
                        className="rounded accent-primary"
                      />
                      <span className="font-medium text-foreground">Async Messaging</span>
                    </label>

                    <label className="flex items-center gap-2 p-2.5 rounded-[8px] bg-secondary border border-border text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formData.feature_flags?.payments_enabled}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            feature_flags: {
                              ...formData.feature_flags!,
                              payments_enabled: e.target.checked,
                            },
                          })
                        }
                        className="rounded accent-primary"
                      />
                      <span className="font-medium text-foreground">Online Payments</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label className="text-[11px] text-muted-foreground font-semibold">Storage Cap (MB)</label>
                      <Input
                        type="number"
                        value={formData.feature_flags?.storage_cap_mb || 1024}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            feature_flags: {
                              ...formData.feature_flags!,
                              storage_cap_mb: Number(e.target.value),
                            },
                          })
                        }
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] text-muted-foreground font-semibold">Daily Email Quota</label>
                      <Input
                        type="number"
                        value={formData.feature_flags?.daily_email_quota || 200}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            feature_flags: {
                              ...formData.feature_flags!,
                              daily_email_quota: Number(e.target.value),
                            },
                          })
                        }
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] text-muted-foreground font-semibold">Portal Signup Policy</label>
                      <select
                        value={formData.feature_flags?.signup_policy || 'open'}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            feature_flags: {
                              ...formData.feature_flags!,
                              signup_policy: e.target.value as any,
                            },
                          })
                        }
                        className="h-10 w-full rounded-[6px] border border-border bg-secondary px-2 text-xs"
                      >
                        <option value="open">Open (Self registration)</option>
                        <option value="known_only">Known Only (Pre-existing)</option>
                      </select>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] text-muted-foreground font-semibold">
                      Cloudflare Turnstile Site Key (Bot Prevention)
                    </label>
                    <Input
                      placeholder="0x4AAAAAAxxxxxxxxx"
                      value={formData.turnstile_site_key || ''}
                      onChange={(e) => setFormData({ ...formData, turnstile_site_key: e.target.value })}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* STEP 4: PRIMARY OWNER ACCOUNT */}
            {step === 4 && (
              <div className="space-y-4 animate-in fade-in duration-150">
                <div className="border-b border-border pb-3">
                  <h2 className="text-sm font-semibold text-foreground">Primary Clinic Owner Credentials</h2>
                  <p className="text-xs text-muted-foreground">
                    This user will be seeded into the tenant database as the primary administrator with full permissions.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">Owner Full Name *</label>
                  <div className="relative">
                    <User className="absolute left-3 top-3 h-4 w-4 text-muted-foreground pointer-events-none" />
                    <Input
                      placeholder="Dr. Eleanor Vance"
                      value={formData.owner_name}
                      onChange={(e) => setFormData({ ...formData, owner_name: e.target.value })}
                      className="pl-9"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground">Owner Email Address *</label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-3 h-4 w-4 text-muted-foreground pointer-events-none" />
                    <Input
                      type="email"
                      placeholder="eleanor@apexhealth.com"
                      value={formData.owner_email}
                      onChange={(e) => setFormData({ ...formData, owner_email: e.target.value })}
                      className="pl-9"
                      required
                    />
                  </div>
                </div>

                <div className="p-3.5 rounded-[8px] bg-secondary border border-border text-xs text-muted-foreground space-y-1">
                  <span className="font-semibold text-foreground">Auto-Generated Master Password</span>
                  <p>
                    A secure 16-character alphanumeric password will be generated automatically and displayed on the next screen once the tenant database is initialized.
                  </p>
                </div>
              </div>
            )}

            {/* Wizard Navigation Buttons */}
            <div className="flex items-center justify-between pt-4 border-t border-border">
              {step > 1 ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setStep(step - 1)}
                  className="gap-1.5 text-xs"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Previous</span>
                </Button>
              ) : (
                <div />
              )}

              {step < 4 ? (
                <Button
                  type="button"
                  onClick={() => setStep(step + 1)}
                  className="gap-1.5 text-xs"
                >
                  <span>Continue</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              ) : (
                <Button
                  type="submit"
                  disabled={loading}
                  className="gap-2 text-xs font-semibold px-6"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>{loading ? 'Provisioning Clinic Database...' : 'Complete Onboarding & Seed Tenant'}</span>
                </Button>
              )}
            </div>
          </form>
        </div>
      )}
    </div>
  )
}

