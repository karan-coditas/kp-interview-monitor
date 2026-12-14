import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CalendarDays, Plus, Pencil, XCircle, Loader2 } from 'lucide-react';
import { SOCKET_EVENTS } from '@ivms/shared';
import { useAuth } from '@/lib/auth-context';
import { useSocket } from '@/lib/socket-context';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { listVisits, cancelVisit, type Visit, type SlotSummary } from './api';
import { ExtendSlotDrawer } from '@/features/ta/ExtendSlotDrawer';

const STATUS_VARIANT: Record<string, 'default' | 'secondary' | 'destructive'> = {
  SCHEDULED: 'secondary',
  ARRIVED: 'default',
  CHECKED_IN: 'default',
  IN_INTERVIEW: 'default',
  OVERTIME: 'destructive',
  CHECKED_OUT: 'secondary',
  CANCELLED: 'destructive',
  NO_SHOW: 'destructive',
  DENIED: 'destructive',
};

type Tab = 'today' | 'upcoming' | 'past';

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-IN', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  });
}

function CancelDialog({
  visitId,
  onDone,
}: {
  visitId: string;
  onDone: () => void;
}) {
  const { accessToken } = useAuth();
  const qc = useQueryClient();
  const [reason, setReason] = useState('');
  const mutation = useMutation({
    mutationFn: () => cancelVisit(visitId, reason, accessToken!),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['visits'] });
      toast.success('Visit cancelled');
      onDone();
    },
    onError: () => toast.error('Failed to cancel visit'),
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="w-full max-w-sm rounded-xl bg-background p-6 shadow-xl">
        <h3 className="mb-3 font-semibold">Cancel Visit</h3>
        <textarea
          className="w-full rounded-md border p-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
          rows={3}
          placeholder="Reason for cancellation (required)"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <div className="mt-4 flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onDone}>
            Back
          </Button>
          <Button
            variant="destructive"
            className="flex-1"
            disabled={!reason.trim() || mutation.isPending}
            onClick={() => mutation.mutate()}
          >
            {mutation.isPending ? <Loader2 className="animate-spin size-4" /> : 'Cancel Visit'}
          </Button>
        </div>
      </div>
    </div>
  );
}

function VisitCard({ visit }: { visit: Visit }) {
  const { accessToken } = useAuth();
  const qc = useQueryClient();
  const [cancelling, setCancelling] = useState(false);
  const [extendSlot, setExtendSlot] = useState<SlotSummary | null>(null);

  const canEdit = visit.status === 'SCHEDULED';
  const canCancel = visit.status === 'SCHEDULED' || visit.status === 'ARRIVED';
  const activeSlot = visit.slots.find(
    (s) => s.status === 'IN_INTERVIEW' || s.status === 'OVERTIME',
  );

  return (
    <>
      <Card>
        <CardContent className="pt-4">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="truncate font-medium">{visit.candidate.name}</p>
              <p className="text-sm text-muted-foreground">{visit.candidate.email}</p>
              {visit.position && (
                <p className="mt-0.5 text-sm text-muted-foreground">Position: {visit.position}</p>
              )}
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <Badge variant={STATUS_VARIANT[visit.status] ?? 'secondary'}>{visit.status}</Badge>
              <span className="text-xs text-muted-foreground">
                {formatDate(visit.visitDate as string)}
              </span>
            </div>
          </div>

          {visit.slots.length > 0 && (
            <ul className="mt-3 space-y-1">
              {visit.slots.map((slot) => (
                <li key={slot.id} className="flex items-center gap-2 text-sm text-muted-foreground">
                  <CalendarDays className="size-3.5 shrink-0" />
                  Round {slot.slotNumber} · {slot.room.name} ·{' '}
                  {formatTime(slot.scheduledStart)} – {formatTime(slot.scheduledEnd)}
                  {(slot.status === 'IN_INTERVIEW' || slot.status === 'OVERTIME') && (
                    <Badge variant={slot.status === 'OVERTIME' ? 'destructive' : 'default'} className="ml-1 text-[10px]">
                      {slot.status.replace('_', ' ')}
                    </Badge>
                  )}
                </li>
              ))}
            </ul>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            {canEdit && (
              <Button asChild variant="outline" size="sm">
                <Link to={`/ta/schedule?edit=${visit.id}`}>
                  <Pencil className="mr-1.5 size-3.5" />
                  Edit
                </Link>
              </Button>
            )}
            {activeSlot && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setExtendSlot(activeSlot)}
              >
                +15 min
              </Button>
            )}
            {canCancel && (
              <Button
                variant="ghost"
                size="sm"
                className="text-destructive hover:text-destructive"
                onClick={() => setCancelling(true)}
              >
                <XCircle className="mr-1.5 size-3.5" />
                Cancel
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
      {cancelling && <CancelDialog visitId={visit.id} onDone={() => setCancelling(false)} />}
      {extendSlot && (
        <ExtendSlotDrawer
          slot={extendSlot}
          candidateName={visit.candidate.name}
          token={accessToken!}
          onDone={() => {
            setExtendSlot(null);
            void qc.invalidateQueries({ queryKey: ['visits'] });
          }}
          onClose={() => setExtendSlot(null)}
        />
      )}
    </>
  );
}

export function MyVisitsPage() {
  const { accessToken } = useAuth();
  const socket = useSocket();
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>('today');

  const today = todayIso();

  const params =
    tab === 'today'
      ? { date: today, owner: 'me' }
      : tab === 'upcoming'
        ? { owner: 'me' }
        : { owner: 'me' };

  const { data: allVisits = [], isPending } = useQuery({
    queryKey: ['visits', tab],
    queryFn: () => listVisits(params, accessToken!),
    enabled: !!accessToken,
  });

  // SEC-09: Real-time arrival notification for TA
  useEffect(() => {
    if (!socket) return;
    function onArrived(data: { visitId?: string; candidateName?: string }) {
      toast.info(
        data.candidateName
          ? `${data.candidateName} has arrived at the security gate`
          : 'A candidate has arrived at the security gate',
        { duration: 8000 },
      );
      void qc.invalidateQueries({ queryKey: ['visits'] });
    }
    socket.on(SOCKET_EVENTS.VISIT_ARRIVED, onArrived);
    return () => { socket.off(SOCKET_EVENTS.VISIT_ARRIVED, onArrived); };
  }, [socket, qc]);

  // Client-side filter for upcoming / past tabs
  const visits = allVisits.filter((v) => {
    const vDate = (v.visitDate as string).slice(0, 10);
    if (tab === 'today') return true;
    if (tab === 'upcoming') return vDate > today;
    return vDate < today;
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">My Visits</h1>
        <Button asChild size="sm">
          <Link to="/ta/schedule">
            <Plus />
            Schedule visit
          </Link>
        </Button>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 rounded-lg border bg-muted p-1 w-fit">
        {(['today', 'upcoming', 'past'] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`rounded-md px-4 py-1.5 text-sm font-medium capitalize transition-colors ${
              tab === t
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {isPending && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="animate-spin size-4" />
          Loading…
        </div>
      )}

      {!isPending && visits.length === 0 && (
        <p className="text-sm text-muted-foreground">
          No {tab} visits.{' '}
          {tab === 'today' && (
            <Link to="/ta/schedule" className="underline underline-offset-4">
              Schedule one now.
            </Link>
          )}
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {visits.map((v) => (
          <VisitCard key={v.id} visit={v} />
        ))}
      </div>
    </div>
  );
}
