import React, { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  Building2,
  Search,
  Filter,
  Download,
  Power,
  RotateCw,
  PlusCircle,
  ExternalLink,
  Trash2,
  HardDrive,
  Calendar,
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  ShieldAlert
} from 'lucide-react'
import { adminApi, type ClinicSummary } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Modal } from '@/components/ui/dialog'
import { toast } from 'sonner'

export const Clinics: React.FC = () => {
  const [clinics, setClinics] = useState<ClinicSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended' | 'deleted'>('all')
  const [planFilter, setPlanFilter] = useState<'all' | 'starter' | 'pro' | 'enterprise'>('all')

  // Action state
  const [actionClinic, setActionClinic] = useState<ClinicSummary | null>(null)
  const [actionType, setActionType] = useState<'suspend' | 'resume' | 'delete' | null>(null)
  const [deleteConfirmationInput, setDeleteConfirmationInput] = useState('')
  const [submittingAction, setSubmittingAction] = useState(false)

  const loadClinics = async () => {
    try {
      setLoading(true)
      const data = await adminApi.listClinics(true)
      setClinics(data)
    } catch (err: any) {
      setError(err?.message || 'Failed to retrieve clinics fleet')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadClinics()
  }, [])

  const filteredClinics = useMemo(() => {
    return clinics.filter((c) => {
      const matchesSearch =
        c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        c.slug.toLowerCase().includes(searchQuery.toLowerCase()) ||
        c.id.toLowerCase().includes(searchQuery.toLowerCase())

      const matchesStatus =
        statusFilter === 'all' ? true : c.status === statusFilter

      const matchesPlan =
        planFilter === 'all' ? true : c.plan === planFilter

      return matchesSearch && matchesStatus && matchesPlan
    })
  }, [clinics, searchQuery, statusFilter, planFilter])

  const handleDownloadBackup = async (c: ClinicSummary) => {
    try {
      toast.info(`Generating SQLite snapshot for ${c.name}...`)
      await adminApi.downloadBackup(c.id, c.slug)
      toast.success(`Backup downloaded for ${c.slug}`)
    } catch (err: any) {
      toast.error(err?.message || 'Failed to download database backup')
    }
  }

  const handleConfirmAction = async () => {
    if (!actionClinic || !actionType) return

    setSubmittingAction(true)
    try {
      if (actionType === 'suspend') {
        await adminApi.suspendClinic(actionClinic.id)
        toast.success(`${actionClinic.name} has been suspended. API access blocked.`)
      } else if (actionType === 'resume') {
        await adminApi.resumeClinic(actionClinic.id)
        toast.success(`${actionClinic.name} has been resumed. API access restored.`)
      } else if (actionType === 'delete') {
        if (deleteConfirmationInput !== `DELETE ${actionClinic.slug}`) {
          toast.error(`Confirmation mismatch. You must type "DELETE ${actionClinic.slug}" exactly.`)
          setSubmittingAction(false)
          return
        }
        await adminApi.deleteClinic(actionClinic.id, false, false)
        toast.success(`${actionClinic.name} soft-deleted. Available for hard purge in 7 days.`)
      }

      await loadClinics()
      setActionClinic(null)
      setActionType(null)
      setDeleteConfirmationInput('')
    } catch (err: any) {
      toast.error(err?.message || 'Action failed')
    } finally {
      setSubmittingAction(false)
    }
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-150">
      {/* Header and New Onboarding Button */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Clinics Directory
          </h1>
          <p className="text-xs text-muted-foreground mt-1">
            Manage all provisioned clinic tenants, database files, subscription plans, and API status.
          </p>
        </div>

        <Link to="/onboard">
          <Button className="gap-2 h-10 px-4 text-xs font-semibold">
            <PlusCircle className="h-4 w-4" />
            <span>Onboard New Clinic</span>
          </Button>
        </Link>
      </div>

      {error && (
        <div className="rounded-[10px] bg-destructive/10 border border-destructive/20 p-4 text-xs text-destructive flex items-center gap-3">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Search and Filters Bar */}
      <div className="rounded-[12px] border border-border bg-card p-4 space-y-3 sm:space-y-0 sm:flex sm:items-center sm:gap-4 sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground pointer-events-none" />
          <Input
            placeholder="Search by clinic name, slug, or ID..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 h-10 text-xs"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Status Filter */}
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Filter className="h-3.5 w-3.5" />
            <span>Status:</span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="h-9 px-2.5 rounded-[6px] border border-border bg-secondary text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
              <option value="deleted">Deleted</option>
            </select>
          </div>

          {/* Plan Filter */}
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span>Plan:</span>
            <select
              value={planFilter}
              onChange={(e) => setPlanFilter(e.target.value as any)}
              className="h-9 px-2.5 rounded-[6px] border border-border bg-secondary text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            >
              <option value="all">All Plans</option>
              <option value="starter">Starter</option>
              <option value="pro">Pro</option>
              <option value="enterprise">Enterprise</option>
            </select>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={loadClinics}
            className="h-9 text-xs gap-1.5"
            title="Refresh fleet list"
          >
            <RotateCw className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {/* Clinics Fleet Table */}
      <div className="rounded-[12px] border border-border bg-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-secondary/70 border-b border-border text-muted-foreground uppercase text-[10px] font-semibold tracking-wider">
              <tr>
                <th className="px-5 py-3.5">Clinic Name & Slug</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5">Subscription Plan</th>
                <th className="px-4 py-3.5">SQLite DB Size</th>
                <th className="px-4 py-3.5">Allowed Origins</th>
                <th className="px-4 py-3.5">Created Date</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-muted-foreground">
                    Fetching tenant databases from control plane...
                  </td>
                </tr>
              ) : filteredClinics.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-12 text-center text-muted-foreground">
                    No clinics match the current search or filters.
                  </td>
                </tr>
              ) : (
                filteredClinics.map((clinic) => (
                  <tr
                    key={clinic.id}
                    className={`hover:bg-muted/40 transition-colors ${
                      clinic.status === 'deleted' ? 'opacity-60 bg-muted/20' : ''
                    }`}
                  >
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-2.5">
                        <div className="h-8 w-8 rounded-[8px] bg-secondary border border-border flex items-center justify-center shrink-0">
                          <Building2 className="h-4 w-4 text-primary" />
                        </div>
                        <div>
                          <Link
                            to={`/clinics/${clinic.id}`}
                            className="font-semibold text-foreground text-sm hover:text-primary transition-colors hover:underline"
                          >
                            {clinic.name}
                          </Link>
                          <div className="text-[11px] text-muted-foreground font-mono mt-0.5">
                            slug: <span className="text-foreground/80 font-medium">{clinic.slug}</span>
                            <span className="mx-1.5 opacity-30">·</span>
                            <span>{clinic.id}</span>
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-4">
                      {clinic.status === 'active' ? (
                        <Badge variant="success">Active</Badge>
                      ) : clinic.status === 'suspended' ? (
                        <Badge variant="warning">Suspended</Badge>
                      ) : (
                        <Badge variant="destructive">Deleted</Badge>
                      )}
                    </td>

                    <td className="px-4 py-4">
                      <Badge variant="secondary" className="capitalize text-[11px] font-medium">
                        {clinic.plan || 'Starter'}
                      </Badge>
                    </td>

                    <td className="px-4 py-4 font-mono text-muted-foreground">
                      <div className="flex items-center gap-1.5">
                        <HardDrive className="h-3 w-3 text-muted-foreground" />
                        <span>{clinic.database_size_mb ? `${clinic.database_size_mb.toFixed(2)} MB` : '0.12 MB'}</span>
                      </div>
                    </td>

                    <td className="px-4 py-4 font-mono text-[11px] text-muted-foreground max-w-[160px] truncate" title={clinic.allowed_origins}>
                      {clinic.allowed_origins || '*'}
                    </td>

                    <td className="px-4 py-4 text-muted-foreground">
                      {new Date(clinic.created_at).toLocaleDateString(undefined, {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                      })}
                    </td>

                    <td className="px-5 py-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {/* Download Backup */}
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleDownloadBackup(clinic)}
                          title="Download SQLite DB Snapshot"
                          className="h-8 w-8 text-muted-foreground hover:text-foreground"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </Button>

                        {/* Suspend / Resume quick toggle */}
                        {clinic.status === 'active' ? (
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => {
                              setActionClinic(clinic)
                              setActionType('suspend')
                            }}
                            title="Suspend Clinic"
                            className="h-8 w-8 text-amber-500 hover:text-amber-600 hover:bg-amber-500/10"
                          >
                            <Power className="h-3.5 w-3.5" />
                          </Button>
                        ) : clinic.status === 'suspended' ? (
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => {
                              setActionClinic(clinic)
                              setActionType('resume')
                            }}
                            title="Resume Clinic"
                            className="h-8 w-8 text-emerald-500 hover:text-emerald-600 hover:bg-emerald-500/10"
                          >
                            <Power className="h-3.5 w-3.5" />
                          </Button>
                        ) : null}

                        {/* Manage Link */}
                        <Link to={`/clinics/${clinic.id}`}>
                          <Button variant="outline" size="sm" className="h-8 text-xs gap-1 font-semibold">
                            <span>Details</span>
                            <ChevronRight className="h-3 w-3" />
                          </Button>
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Footer info */}
        <div className="p-4 border-t border-border bg-secondary/30 flex items-center justify-between text-xs text-muted-foreground">
          <span>Showing {filteredClinics.length} of {clinics.length} clinical nodes</span>
          <span className="font-mono text-[11px]">Database cluster: control.db + /tenants/*.db</span>
        </div>
      </div>

      {/* Confirmation Modal (Suspend / Resume / Delete) */}
      <Modal
        isOpen={Boolean(actionClinic && actionType)}
        onClose={() => {
          setActionClinic(null)
          setActionType(null)
          setDeleteConfirmationInput('')
        }}
        title={
          actionType === 'suspend'
            ? `Suspend ${actionClinic?.name}?`
            : actionType === 'resume'
            ? `Resume ${actionClinic?.name}?`
            : `Delete ${actionClinic?.name}?`
        }
        description={
          actionType === 'suspend'
            ? 'Suspending this clinic immediately cuts off all API access, staff login, and patient portal sessions.'
            : actionType === 'resume'
            ? 'Resuming this clinic will restore normal operation and allow all authorized staff to connect.'
            : 'Soft-deleting flags this tenant as inactive. Physical database files remain safely held for 7 days before hard purge.'
        }
      >
        <div className="space-y-4 pt-2">
          {actionType === 'delete' && (
            <div className="space-y-2">
              <div className="p-3 rounded-[8px] bg-destructive/10 border border-destructive/20 text-xs text-destructive space-y-1">
                <div className="font-semibold flex items-center gap-1.5">
                  <ShieldAlert className="h-4 w-4" />
                  Irreversible Deletion Safeguard
                </div>
                <p>
                  To confirm soft-deletion, please type <span className="font-mono font-bold">DELETE {actionClinic?.slug}</span> below:
                </p>
              </div>

              <Input
                placeholder={`DELETE ${actionClinic?.slug}`}
                value={deleteConfirmationInput}
                onChange={(e) => setDeleteConfirmationInput(e.target.value)}
                className="h-10 text-xs font-mono"
              />
            </div>
          )}

          <div className="flex justify-end gap-3 pt-4 border-t border-border">
            <Button
              variant="outline"
              onClick={() => {
                setActionClinic(null)
                setActionType(null)
                setDeleteConfirmationInput('')
              }}
              disabled={submittingAction}
            >
              Cancel
            </Button>
            <Button
              variant={actionType === 'delete' || actionType === 'suspend' ? 'destructive' : 'default'}
              onClick={handleConfirmAction}
              disabled={
                submittingAction ||
                (actionType === 'delete' && deleteConfirmationInput !== `DELETE ${actionClinic?.slug}`)
              }
            >
              {submittingAction
                ? 'Applying...'
                : actionType === 'suspend'
                ? 'Confirm Suspend'
                : actionType === 'resume'
                ? 'Confirm Resume'
                : 'Confirm Deletion'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}

