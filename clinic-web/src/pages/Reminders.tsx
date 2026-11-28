import React, { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Bell, Send, CheckCircle2, MessageSquare } from 'lucide-react'
import { apiClient } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

interface ReminderItem {
  id: string
  patient_id: string
  patient_name: string
  patient_phone: string
  appointment_id?: string | null
  reminder_type: string
  channel: string
  status: string
  message: string
  click_to_send_url: string
  scheduled_for: string
  sent_at?: string | null
}

export const Reminders: React.FC = () => {
  const queryClient = useQueryClient()
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'sent'>('all')

  const { data: reminders = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['reminders', statusFilter],
    queryFn: () =>
      apiClient<ReminderItem[]>(
        `/api/clinic/reminders${statusFilter !== 'all' ? `?status=${statusFilter}` : ''}`
      ),
  })

  const markSentMutation = useMutation({
    mutationFn: (id: string) =>
      apiClient(`/api/clinic/reminders/${encodeURIComponent(id)}/mark-sent`, {
        method: 'POST',
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['reminders'] })
      toast.success('Reminder marked as sent')
    },
    onError: (err: Error) => toast.error(err.message || 'Failed to mark reminder'),
  })

  const handleDispatch = (rem: ReminderItem) => {
    if (rem.click_to_send_url) {
      window.open(rem.click_to_send_url, '_blank', 'noopener,noreferrer')
    }
    if (rem.status !== 'sent') {
      markSentMutation.mutate(rem.id)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Patient Reminders</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Automated appointment &amp; follow-up reminders with 1-click WhatsApp / SMS dispatch.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {(['all', 'pending', 'sent'] as const).map((st) => (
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

      <Card className="rounded-[12px]">
        <CardHeader className="pb-3 border-b">
          <CardTitle className="text-base">Reminder Queue</CardTitle>
          <CardDescription>Real reminders generated from upcoming confirmed visits.</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-4 space-y-3">
              {[1, 2, 3].map((n) => (
                <Skeleton key={n} className="h-16 w-full" />
              ))}
            </div>
          ) : isError ? (
            <div className="p-8 text-center space-y-2">
              <p className="text-sm text-destructive">Failed to load reminders.</p>
              <Button size="sm" variant="outline" onClick={() => refetch()}>
                Retry
              </Button>
            </div>
          ) : reminders.length === 0 ? (
            <div className="py-12 text-center space-y-2 text-muted-foreground">
              <Bell className="h-9 w-9 mx-auto opacity-40" />
              <p className="text-sm font-medium">No reminders in this queue</p>
              <p className="text-xs">
                Reminders appear automatically as upcoming appointments are booked and approved.
              </p>
            </div>
          ) : (
            <div className="divide-y">
              {reminders.map((rem) => (
                <div
                  key={rem.id}
                  className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
                >
                  <div className="space-y-1 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge className="font-mono text-xs">{rem.patient_id}</Badge>
                      <span className="font-semibold text-sm">{rem.patient_name}</span>
                      <span className="text-xs text-muted-foreground">{rem.patient_phone}</span>
                      <Badge variant={rem.status === 'sent' ? 'success' : 'warning'} className="capitalize">
                        {rem.status}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                      <MessageSquare className="h-3.5 w-3.5 shrink-0" />
                      {rem.message}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      size="sm"
                      variant={rem.status === 'sent' ? 'outline' : 'default'}
                      onClick={() => handleDispatch(rem)}
                      className="rounded-[8px]"
                    >
                      {rem.status === 'sent' ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />
                          Resend
                        </>
                      ) : (
                        <>
                          <Send className="h-3.5 w-3.5 mr-1.5" />
                          Send via {rem.channel.toUpperCase()}
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
