import React, { useState, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  Receipt,
  Plus,
  Printer,
  IndianRupee,
  Search,
  UserCheck,
  Trash2,
  CreditCard,
  X,
  CheckCircle2,
} from 'lucide-react'
import { apiClient } from '@/lib/api'
import { clinicConfig } from '@/config/clinic'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

interface InvoiceItemDTO {
  id: string
  item_type: string
  description: string
  quantity: number
  unit_price_cents: number
  total_price_cents: number
}

interface InvoiceDTO {
  id: string
  patient_id: string
  patient_name: string
  patient_phone?: string
  patient_address?: string
  invoice_number: string
  total_cents: number
  paid_cents: number
  status: string
  notes?: string | null
  created_at: string
  items?: InvoiceItemDTO[]
}

interface PatientLookup {
  id: string
  name: string
  phone: string
  address?: string | null
  occupation?: string | null
}

interface LineDraft {
  item_type: 'service' | 'medicine' | 'custom'
  description: string
  quantity: number
  unit_price_inr: string
}

interface ClinicSettingsInfo {
  clinic_name: string
  doctor_name: string
  qualification?: string
  registration_no?: string
  phone?: string
  address?: string
  consultation_fee_cents?: number
}

const formatINR = (cents: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format((cents || 0) / 100)

export const Billing: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams()
  const queryClient = useQueryClient()

  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'unpaid' | 'partial' | 'paid'>('all')

  // Direct on-page "Generate Bill by Patient ID" state (#5)
  const [patientIdInput, setPatientIdInput] = useState('')
  const [patientPickerSearch, setPatientPickerSearch] = useState('')
  const [verifiedPatient, setVerifiedPatient] = useState<PatientLookup | null>(null)
  const [lookupError, setLookupError] = useState('')
  const [isLookingUp, setIsLookingUp] = useState(false)

  const [items, setItems] = useState<LineDraft[]>([
    { item_type: 'service', description: 'Clinical Consultation', quantity: 1, unit_price_inr: '500' },
  ])
  const [discountInr, setDiscountInr] = useState('0')
  const [taxInr, setTaxInr] = useState('0')
  const [invoiceNotes, setInvoiceNotes] = useState('')
  const [instantPayMethod, setInstantPayMethod] = useState<'upi' | 'cash' | 'card' | 'bank_transfer'>('upi')

  // Record payment modal
  const [payingInvoice, setPayingInvoice] = useState<InvoiceDTO | null>(null)
  const [paymentAmountInr, setPaymentAmountInr] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'upi' | 'card' | 'bank_transfer'>('upi')
  const [transactionRef, setTransactionRef] = useState('')

  // Receipt printing state
  const [printingInvoice, setPrintingInvoice] = useState<InvoiceDTO | null>(null)

  const { data: settings } = useQuery({
    queryKey: ['clinic-settings'],
    queryFn: () => apiClient<ClinicSettingsInfo>('/api/clinic/settings'),
  })

  const { data: invoices = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['invoices'],
    queryFn: () => apiClient<InvoiceDTO[]>('/api/clinic/invoices'),
  })

  const { data: pickerPatients } = useQuery({
    queryKey: ['patients-billing-picker', patientPickerSearch],
    queryFn: () =>
      apiClient<{ patients: PatientLookup[] }>(
        `/api/clinic/patients?limit=8${
          patientPickerSearch.trim()
            ? `&search=${encodeURIComponent(patientPickerSearch.trim())}`
            : ''
        }`
      ),
  })

  useEffect(() => {
    if (settings?.consultation_fee_cents && settings.consultation_fee_cents > 0) {
      setItems((prev) =>
        prev.length === 1 && prev[0].description === 'Clinical Consultation'
          ? [{ ...prev[0], unit_price_inr: String(settings.consultation_fee_cents! / 100) }]
          : prev
      )
    }
  }, [settings?.consultation_fee_cents])

  const lookupPatient = async (rawId: string) => {
    const clean = rawId.trim().toUpperCase()
    if (!clean) {
      setVerifiedPatient(null)
      setLookupError('')
      return
    }
    setIsLookingUp(true)
    setLookupError('')
    try {
      const p = await apiClient<PatientLookup>(`/api/clinic/patients/${encodeURIComponent(clean)}`)
      setVerifiedPatient(p)
      setPatientIdInput(p.id)
    } catch {
      setVerifiedPatient(null)
      setLookupError(`No registered patient found with ID "${clean}".`)
    } finally {
      setIsLookingUp(false)
    }
  }

  useEffect(() => {
    const qpId = searchParams.get('patient_id')
    if (qpId) {
      setPatientIdInput(qpId.toUpperCase())
      lookupPatient(qpId)
      setSearchParams({}, { replace: true })
    }
  }, [searchParams, setSearchParams])

  const createInvoiceMutation = useMutation({
    mutationFn: async ({
      payload,
      markPaidNow,
    }: {
      payload: Record<string, unknown>
      markPaidNow: boolean
    }) => {
      const created = await apiClient<InvoiceDTO>('/api/clinic/invoices', {
        method: 'POST',
        body: JSON.stringify(payload),
      })
      if (markPaidNow && created.total_cents > 0) {
        await apiClient(`/api/clinic/invoices/${encodeURIComponent(created.id)}/payments`, {
          method: 'POST',
          body: JSON.stringify({
            amount_cents: created.total_cents,
            payment_method: instantPayMethod,
          }),
        })
      }
      return created
    },
    onSuccess: (_res, vars) => {
      queryClient.invalidateQueries({ queryKey: ['invoices'] })
      queryClient.invalidateQueries({ queryKey: ['analytics-dashboard'] })
      setVerifiedPatient(null)
      setPatientIdInput('')
      setInvoiceNotes('')
      setDiscountInr('0')
      setTaxInr('0')
      toast.success(vars.markPaidNow ? 'Invoice generated & marked paid!' : 'Invoice generated successfully')
    },
    onError: (err: Error) => toast.error(err.message || 'Failed to generate invoice'),
  })

  const paymentMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      apiClient(`/api/clinic/invoices/${encodeURIComponent(id)}/payments`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['invoices'] })
      queryClient.invalidateQueries({ queryKey: ['analytics-dashboard'] })
      setPayingInvoice(null)
      setPaymentAmountInr('')
      setTransactionRef('')
      toast.success('Payment recorded')
    },
    onError: (err: Error) => toast.error(err.message || 'Failed to record payment'),
  })

  const subtotalCents = items.reduce((sum, item) => {
    const unitCents = Math.round((parseFloat(item.unit_price_inr) || 0) * 100)
    return sum + unitCents * (item.quantity || 1)
  }, 0)
  const discountCents = Math.round((parseFloat(discountInr) || 0) * 100)
  const taxCents = Math.round((parseFloat(taxInr) || 0) * 100)
  const grandTotalCents = Math.max(0, subtotalCents - discountCents + taxCents)

  const submitBill = (markPaidNow: boolean) => {
    if (!verifiedPatient) {
      toast.error('Enter and verify a Patient ID first (e.g. PFH-101)')
      return
    }
    const validItems = items
      .filter((it) => it.description.trim() && (parseFloat(it.unit_price_inr) || 0) >= 0)
      .map((it) => ({
        item_type: it.item_type,
        description: it.description.trim(),
        quantity: Math.max(1, it.quantity || 1),
        unit_price_cents: Math.round((parseFloat(it.unit_price_inr) || 0) * 100),
      }))
    if (validItems.length === 0) {
      toast.error('Add at least one billing line item')
      return
    }

    createInvoiceMutation.mutate({
      markPaidNow,
      payload: {
        patient_id: verifiedPatient.id,
        discount_cents: discountCents,
        tax_cents: taxCents,
        notes: invoiceNotes.trim() || undefined,
        items: validItems,
      },
    })
  }

  const handlePaymentSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!payingInvoice) return
    const amountCents = Math.round((parseFloat(paymentAmountInr) || 0) * 100)
    if (amountCents <= 0) {
      toast.error('Enter a valid payment amount')
      return
    }
    paymentMutation.mutate({
      id: payingInvoice.id,
      payload: {
        amount_cents: amountCents,
        payment_method: paymentMethod,
        transaction_ref: transactionRef.trim() || undefined,
      },
    })
  }

  const handlePrintReceipt = (inv: InvoiceDTO) => {
    setPrintingInvoice(inv)
    requestAnimationFrame(() => {
      setTimeout(() => {
        window.print()
      }, 80)
    })
  }

  const filteredInvoices = invoices.filter((inv) => {
    if (statusFilter !== 'all' && inv.status !== statusFilter) return false
    if (!searchQuery.trim()) return true
    const q = searchQuery.toLowerCase()
    return (
      inv.patient_id.toLowerCase().includes(q) ||
      inv.patient_name.toLowerCase().includes(q) ||
      inv.invoice_number.toLowerCase().includes(q)
    )
  })

  const totalBilledCents = invoices.reduce((s, inv) => s + (inv.total_cents || 0), 0)
  const totalCollectedCents = invoices.reduce((s, inv) => s + (inv.paid_cents || 0), 0)
  const totalOutstandingCents = Math.max(0, totalBilledCents - totalCollectedCents)

  return (
    <div className="space-y-6">
      <div className="print:hidden space-y-6">
        {/* Header */}
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Billing &amp; Invoices</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Generate patient bills directly by Patient ID (e.g. PFH-101), collect payments, and print receipts.
          </p>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Card className="rounded-[12px]">
            <CardHeader className="pb-1">
              <CardDescription>Total Billed</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{formatINR(totalBilledCents)}</div>
            </CardContent>
          </Card>
          <Card className="rounded-[12px]">
            <CardHeader className="pb-1">
              <CardDescription>Collected Payments</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
                {formatINR(totalCollectedCents)}
              </div>
            </CardContent>
          </Card>
          <Card className="rounded-[12px]">
            <CardHeader className="pb-1">
              <CardDescription>Outstanding Balance</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-amber-600 dark:text-amber-400">
                {formatINR(totalOutstandingCents)}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Always-Visible "Generate Bill by Patient ID" Builder (#5) */}
        <Card className="rounded-[12px] border-primary/30">
          <CardHeader className="border-b pb-4">
            <CardTitle className="text-base flex items-center gap-2">
              <Receipt className="h-4 w-4 text-primary" />
              Generate Bill by Patient ID
            </CardTitle>
            <CardDescription>
              Look up a patient by their unique Patient ID to auto-link demographics and create an invoice.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-5 space-y-5">
            {/* Step A: Patient ID Lookup */}
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row gap-2 max-w-xl">
                <Input
                  value={patientIdInput}
                  onChange={(e) => {
                    setPatientIdInput(e.target.value.toUpperCase())
                    setVerifiedPatient(null)
                    setLookupError('')
                  }}
                  placeholder="Enter Patient ID (e.g. PFH-101)"
                  className="font-mono uppercase"
                />
                <Button
                  type="button"
                  variant="outline"
                  disabled={isLookingUp || !patientIdInput.trim()}
                  onClick={() => lookupPatient(patientIdInput)}
                  className="shrink-0"
                >
                  <Search className="h-4 w-4 mr-1.5" />
                  {isLookingUp ? 'Searching...' : 'Verify Patient ID'}
                </Button>
              </div>

              {lookupError && <p className="text-xs text-destructive">{lookupError}</p>}

              {!verifiedPatient ? (
                <div className="rounded-[10px] border bg-muted/30 p-3 space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="text-xs font-medium text-muted-foreground">
                      Quick-select registered patient:
                    </span>
                    <input
                      type="text"
                      value={patientPickerSearch}
                      onChange={(e) => setPatientPickerSearch(e.target.value)}
                      placeholder="Filter by ID or name..."
                      className="text-xs px-2.5 py-1.5 rounded-[6px] border bg-background w-full sm:w-52"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(pickerPatients?.patients ?? []).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setPatientIdInput(p.id)
                          setVerifiedPatient(p)
                          setLookupError('')
                        }}
                        className="text-xs px-2.5 py-1.5 rounded-[8px] border bg-card hover:border-primary transition-colors cursor-pointer flex items-center gap-1.5"
                      >
                        <span className="font-mono font-bold text-primary">{p.id}</span>
                        <span>{p.name}</span>
                      </button>
                    ))}
                    {(pickerPatients?.patients ?? []).length === 0 && (
                      <span className="text-xs text-muted-foreground">
                        No matching patients found. Register a patient first under Patients.
                      </span>
                    )}
                  </div>
                </div>
              ) : (
                <div className="rounded-[10px] border border-emerald-500/30 bg-emerald-500/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <UserCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      <Badge className="font-mono">{verifiedPatient.id}</Badge>
                      <span className="font-semibold text-sm">{verifiedPatient.name}</span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {verifiedPatient.phone}
                      {verifiedPatient.address ? ` · ${verifiedPatient.address}` : ''}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setVerifiedPatient(null)
                      setPatientIdInput('')
                    }}
                  >
                    Change Patient
                  </Button>
                </div>
              )}
            </div>

            {/* Step B: Spacious Non-Overlapping Line Items */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Bill Line Items
                </label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setItems([
                      ...items,
                      { item_type: 'service', description: '', quantity: 1, unit_price_inr: '0' },
                    ])
                  }
                  className="h-8 rounded-[8px]"
                >
                  <Plus className="h-3.5 w-3.5 mr-1" />
                  Add Line Item
                </Button>
              </div>

              <div className="space-y-2.5">
                {items.map((item, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 p-3 rounded-[10px] border bg-muted/20 items-end"
                  >
                    <div className="sm:col-span-5">
                      <label className="text-[11px] font-medium mb-1 block">Description</label>
                      <Input
                        placeholder="Consultation / Procedure / Medicine"
                        value={item.description}
                        onChange={(e) => {
                          const copy = [...items]
                          copy[idx].description = e.target.value
                          setItems(copy)
                        }}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-[11px] font-medium mb-1 block">Category</label>
                      <select
                        value={item.item_type}
                        onChange={(e) => {
                          const copy = [...items]
                          copy[idx].item_type = e.target.value as LineDraft['item_type']
                          setItems(copy)
                        }}
                        className="flex h-10 w-full rounded-[6px] border border-input bg-secondary px-2.5 text-xs"
                      >
                        <option value="service">Service</option>
                        <option value="medicine">Medicine</option>
                        <option value="custom">Other</option>
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-[11px] font-medium mb-1 block">Qty</label>
                      <Input
                        type="number"
                        min={1}
                        value={item.quantity}
                        onChange={(e) => {
                          const copy = [...items]
                          copy[idx].quantity = Math.max(1, parseInt(e.target.value, 10) || 1)
                          setItems(copy)
                        }}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-[11px] font-medium mb-1 block">Rate (₹)</label>
                      <Input
                        type="number"
                        min={0}
                        step="0.01"
                        value={item.unit_price_inr}
                        onChange={(e) => {
                          const copy = [...items]
                          copy[idx].unit_price_inr = e.target.value
                          setItems(copy)
                        }}
                      />
                    </div>
                    <div className="sm:col-span-1 flex justify-end">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="text-destructive h-10 w-10"
                        disabled={items.length === 1}
                        onClick={() => setItems(items.filter((_, i) => i !== idx))}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Step C: Adjustments & Actions */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-1">
              <div>
                <label className="text-xs font-medium mb-1 block">Discount (₹)</label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={discountInr}
                  onChange={(e) => setDiscountInr(e.target.value)}
                />
              </div>
              <div>
                <label className="text-xs font-medium mb-1 block">Tax / GST (₹)</label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={taxInr}
                  onChange={(e) => setTaxInr(e.target.value)}
                />
              </div>
              <div>
                <label className="text-xs font-medium mb-1 block">Payment Mode (if paid now)</label>
                <select
                  value={instantPayMethod}
                  onChange={(e) => setInstantPayMethod(e.target.value as typeof instantPayMethod)}
                  className="flex h-10 w-full rounded-[6px] border border-input bg-secondary px-3 text-sm"
                >
                  <option value="upi">UPI / QR</option>
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                  <option value="bank_transfer">Bank Transfer</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-medium mb-1 block">Notes</label>
                <Input
                  value={invoiceNotes}
                  onChange={(e) => setInvoiceNotes(e.target.value)}
                  placeholder="Optional note"
                />
              </div>
            </div>

            <div className="rounded-[10px] border bg-muted/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <span className="text-xs text-muted-foreground block">Total Bill Payable</span>
                <span className="text-2xl font-bold inline-flex items-center">
                  <IndianRupee className="h-5 w-5 mr-0.5" />
                  {(grandTotalCents / 100).toFixed(2)}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <Button
                  type="button"
                  variant="outline"
                  disabled={!verifiedPatient || createInvoiceMutation.isPending}
                  onClick={() => submitBill(false)}
                  className="rounded-[10px]"
                >
                  Generate Unpaid Invoice
                </Button>
                <Button
                  type="button"
                  disabled={!verifiedPatient || createInvoiceMutation.isPending}
                  onClick={() => submitBill(true)}
                  className="rounded-[10px]"
                >
                  <CheckCircle2 className="h-4 w-4 mr-1.5" />
                  {createInvoiceMutation.isPending ? 'Generating...' : 'Generate & Mark Paid'}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Invoices List Filters */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search invoices by Patient ID, name, or invoice #..."
              className="pl-9"
            />
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {(['all', 'unpaid', 'partial', 'paid'] as const).map((st) => (
              <Button
                key={st}
                size="sm"
                variant={statusFilter === st ? 'default' : 'outline'}
                onClick={() => setStatusFilter(st)}
                className="rounded-[8px] capitalize text-xs"
              >
                {st}
              </Button>
            ))}
          </div>
        </div>

        {/* Invoices List */}
        <Card className="rounded-[12px] overflow-hidden">
          <CardHeader className="pb-3 border-b">
            <CardTitle className="text-base">Issued Invoices</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {isLoading ? (
              <div className="p-4 space-y-3">
                {[1, 2, 3].map((n) => (
                  <Skeleton key={n} className="h-16 w-full" />
                ))}
              </div>
            ) : isError ? (
              <div className="p-8 text-center space-y-3">
                <p className="text-sm text-destructive">Failed to load invoices.</p>
                <Button size="sm" variant="outline" onClick={() => refetch()}>
                  Retry
                </Button>
              </div>
            ) : filteredInvoices.length === 0 ? (
              <div className="py-12 text-center space-y-2 text-muted-foreground">
                <Receipt className="h-10 w-10 mx-auto opacity-40" />
                <p className="font-medium text-sm">No invoices yet</p>
                <p className="text-xs">Use the Patient ID bill generator above to issue your first invoice.</p>
              </div>
            ) : (
              <div className="divide-y">
                {filteredInvoices.map((inv) => {
                  const dueCents = Math.max(0, inv.total_cents - inv.paid_cents)
                  return (
                    <div
                      key={inv.id}
                      className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-muted/30 transition-colors"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs font-bold">{inv.invoice_number}</span>
                          <Badge className="font-mono text-xs">{inv.patient_id}</Badge>
                          <span className="font-semibold text-sm">{inv.patient_name}</span>
                          <Badge
                            variant={
                              inv.status === 'paid'
                                ? 'success'
                                : inv.status === 'partial'
                                ? 'warning'
                                : 'destructive'
                            }
                            className="capitalize"
                          >
                            {inv.status}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {new Date(inv.created_at).toLocaleDateString()} ·{' '}
                          {(inv.items ?? []).length > 0
                            ? inv.items!.map((i) => `${i.description} ×${i.quantity}`).join(', ')
                            : 'Consultation & Services'}
                        </p>
                      </div>

                      <div className="flex items-center gap-3 flex-wrap justify-end">
                        <div className="text-right mr-1">
                          <div className="font-bold text-sm">{formatINR(inv.total_cents)}</div>
                          <div className="text-xs text-muted-foreground">
                            {dueCents > 0 ? `Due: ${formatINR(dueCents)}` : 'Fully Settled'}
                          </div>
                        </div>
                        {dueCents > 0 && (
                          <Button
                            size="sm"
                            onClick={() => {
                              setPayingInvoice(inv)
                              setPaymentAmountInr(String(dueCents / 100))
                            }}
                            className="h-8 rounded-[8px]"
                          >
                            <CreditCard className="h-3.5 w-3.5 mr-1.5" />
                            Collect Payment
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handlePrintReceipt(inv)}
                          className="h-8 rounded-[8px]"
                        >
                          <Printer className="h-3.5 w-3.5 mr-1.5" />
                          Receipt
                        </Button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Record Payment Modal */}
      {payingInvoice && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 print:hidden">
          <div className="bg-card border rounded-[12px] shadow-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold">Record Payment</h2>
                <p className="text-xs text-muted-foreground">
                  {payingInvoice.invoice_number} · {payingInvoice.patient_name} ({payingInvoice.patient_id})
                </p>
              </div>
              <Button size="icon" variant="ghost" onClick={() => setPayingInvoice(null)}>
                <X className="h-4 w-4" />
              </Button>
            </div>

            <form onSubmit={handlePaymentSubmit} className="space-y-4">
              <div>
                <label className="text-xs font-medium mb-1 block">Amount Received (₹) *</label>
                <Input
                  type="number"
                  min={1}
                  step="0.01"
                  value={paymentAmountInr}
                  onChange={(e) => setPaymentAmountInr(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="text-xs font-medium mb-1 block">Payment Method</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as typeof paymentMethod)}
                  className="flex h-10 w-full rounded-[6px] border border-input bg-secondary px-3 text-sm"
                >
                  <option value="upi">UPI / QR</option>
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                  <option value="bank_transfer">Bank Transfer</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-medium mb-1 block">Transaction / Ref ID</label>
                <Input
                  value={transactionRef}
                  onChange={(e) => setTransactionRef(e.target.value)}
                  placeholder="Optional UPI / Card ref #"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t">
                <Button type="button" variant="outline" onClick={() => setPayingInvoice(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={paymentMutation.isPending}>
                  {paymentMutation.isPending ? 'Saving...' : 'Confirm Payment'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Print-Only Receipt Sheet */}
      {printingInvoice && (
        <div className="hidden print:block p-8 bg-white text-black max-w-2xl mx-auto font-sans">
          <div className="border-b-2 border-black pb-4 flex justify-between items-start">
            <div>
              <h1 className="text-2xl font-bold">{settings?.clinic_name || clinicConfig.clinicName}</h1>
              <p className="text-xs text-neutral-600">{settings?.address || clinicConfig.address}</p>
              <p className="text-xs text-neutral-600">Phone: {settings?.phone || clinicConfig.phone}</p>
            </div>
            <div className="text-right">
              <div className="text-sm font-bold uppercase tracking-wider">Official Receipt</div>
              <div className="font-mono text-sm font-bold mt-1">{printingInvoice.invoice_number}</div>
              <div className="text-xs text-neutral-600">
                Date: {new Date(printingInvoice.created_at).toLocaleDateString()}
              </div>
            </div>
          </div>

          <div className="py-4 border-b border-neutral-300 grid grid-cols-2 gap-4 text-xs">
            <div>
              <div className="text-neutral-500">Billed To</div>
              <div className="font-bold text-sm">{printingInvoice.patient_name}</div>
              <div className="font-mono">Patient ID: {printingInvoice.patient_id}</div>
              {printingInvoice.patient_phone && <div>{printingInvoice.patient_phone}</div>}
              {printingInvoice.patient_address && <div>{printingInvoice.patient_address}</div>}
            </div>
            <div className="text-right">
              <div className="text-neutral-500">Attending Physician</div>
              <div className="font-bold text-sm">{settings?.doctor_name || clinicConfig.doctorName}</div>
              {settings?.registration_no && (
                <div className="font-mono">Reg No: {settings.registration_no}</div>
              )}
            </div>
          </div>

          <table className="w-full text-xs my-4 border border-neutral-300">
            <thead className="bg-neutral-100 border-b border-neutral-300">
              <tr>
                <th className="p-2 text-left">Description</th>
                <th className="p-2 text-right">Qty</th>
                <th className="p-2 text-right">Rate</th>
                <th className="p-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200">
              {(printingInvoice.items ?? []).length > 0 ? (
                printingInvoice.items!.map((it) => (
                  <tr key={it.id}>
                    <td className="p-2">{it.description}</td>
                    <td className="p-2 text-right">{it.quantity}</td>
                    <td className="p-2 text-right">{formatINR(it.unit_price_cents)}</td>
                    <td className="p-2 text-right font-semibold">{formatINR(it.total_price_cents)}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td className="p-2">Clinical Consultation &amp; Services</td>
                  <td className="p-2 text-right">1</td>
                  <td className="p-2 text-right">{formatINR(printingInvoice.total_cents)}</td>
                  <td className="p-2 text-right font-semibold">{formatINR(printingInvoice.total_cents)}</td>
                </tr>
              )}
            </tbody>
          </table>

          <div className="flex justify-end text-xs">
            <div className="w-64 space-y-1.5">
              <div className="flex justify-between">
                <span>Total Amount</span>
                <span className="font-bold">{formatINR(printingInvoice.total_cents)}</span>
              </div>
              <div className="flex justify-between">
                <span>Amount Paid</span>
                <span className="font-bold">{formatINR(printingInvoice.paid_cents)}</span>
              </div>
              <div className="flex justify-between border-t border-black pt-1.5 text-sm font-bold">
                <span>Balance Due</span>
                <span>{formatINR(Math.max(0, printingInvoice.total_cents - printingInvoice.paid_cents))}</span>
              </div>
            </div>
          </div>

          <div className="mt-12 pt-4 border-t border-neutral-300 flex justify-between text-[11px] text-neutral-500">
            <span>Thank you for choosing {settings?.clinic_name || clinicConfig.clinicName}</span>
            <span>Authorized Signatory</span>
          </div>
        </div>
      )}
    </div>
  )
}
