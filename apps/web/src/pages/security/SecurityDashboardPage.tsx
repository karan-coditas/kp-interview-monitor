import { useState, useEffect, useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, QrCode, LogIn } from 'lucide-react';
import { SOCKET_EVENTS } from '@ivms/shared';
import { useAuth } from '@/lib/auth-context';
import { useSocket } from '@/lib/socket-context';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { listTodayVisits, startSlot, endSlot, type SecurityVisit } from '@/features/security/api';
import { QrScanModal } from '@/features/security/QrScanModal';
import { ArriveDrawer } from '@/features/security/ArriveDrawer';
import { VerifyDrawer } from '@/features/security/VerifyDrawer';
import { CheckoutDrawer } from '@/features/security/CheckoutDrawer';

// ---------------------------------------------------------------------------
// Status → column mapping
// ---------------------------------------------------------------------------

type Column = 'Expected' | 'Arrived' | 'In Interview' | 'Overtime' | 'Checked Out';

const STATUS_COLUMN: Record<string, Column> = {
  SCHEDULED: 'Expected',
  ARRIVED: 'Arrived',
  CHECKED_IN: 'Arrived',
  IN_INTERVIEW: 'In Interview',
  OVERTIME: 'Overtime',
  CHECKED_OUT: 'Checked Out',
};

const COLUMNS: Column[] = ['Expected', 'Arrived', 'In Interview', 'Overtime', 'Checked Out'];

const COLUMN_STYLES: Record<Column, string> = {
  'Expected': 'border-t-blue-400',
  'Arrived': 'border-t-yellow-400',
  'In Interview': 'border-t-green-400',
  'Overtime': 'border-t-red-400',
  'Checked Out': 'border-t-gray-400',
};

// ---------------------------------------------------------------------------
// Countdown helpers
// ---------------------------------------------------------------------------

function useNow(intervalMs = 10_000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

function formatCountdown(endIso: string, now: number): string {
  const diff = new Date(endIso).getTime() - now;
  if (diff <= 0) {
    const over = Math.abs(diff);
    const m = Math.floor(over / 60_000);
    const s = Math.floor((over % 60_000) / 1000);
    return `-${m}:${String(s).padStart(2, '0')} overtime`;
  }
  const m = Math.floor(diff / 60_000);
  const s = Math.floor((diff % 60_000) / 1000);
  return `${m}:${String(s).padStart(2, '0')} left`;
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
    hour12: false,
  });
}

// ---------------------------------------------------------------------------
// Visit card
// ---------------------------------------------------------------------------

function VisitCard({
  visit,
  now,
  token,
  onArrive,
  onVerify,
  onCheckout,
  onRefresh,
}: {
  visit: SecurityVisit;
  now: number;
  token: string;
  onArrive: (v: SecurityVisit) => void;
  onVerify: (v: SecurityVisit) => void;
  onCheckout: (v: SecurityVisit) => void;
  onRefresh: () => void;
}) {
  const [busy, setBusy] = useState(false);

  const activeSlot = visit.slots.find(
    (s) => s.status === 'IN_INTERVIEW' || s.status === 'OVERTIME',
  );
  const scheduledSlot = visit.slots.find((s) => s.status === 'SCHEDULED');
  const displaySlot = activeSlot ?? scheduledSlot ?? visit.slots[0];

  const isOvertime = visit.status === 'OVERTIME';
  const canArrive = visit.status === 'SCHEDULED';
  const canVerify = visit.status === 'ARRIVED' || visit.status === 'CHECKED_IN';
  // Start: visit is CHECKED_IN and there is a SCHEDULED slot to start
  const canStart = visit.status === 'CHECKED_IN' && !!scheduledSlot;
  // End: there is an active IN_INTERVIEW or OVERTIME slot
  const canEnd = !!activeSlot && (visit.status === 'IN_INTERVIEW' || visit.status === 'OVERTIME');
  // Checkout: visit is CHECKED_IN with no active slot (all rounds done) OR any terminal-eligible status
  const canCheckout =
    (visit.status === 'CHECKED_IN' && !activeSlot && !scheduledSlot) ||
    visit.status === 'IN_INTERVIEW' ||
    visit.status === 'OVERTIME';

  async function handleStart() {
    if (!scheduledSlot) return;
    setBusy(true);
    try {
      await startSlot(scheduledSlot.id, token);
      onRefresh();
    } catch {
      // error surfaced via toast by use-socket-toasts
    } finally {
      setBusy(false);
    }
  }

  async function handleEnd() {
    if (!activeSlot) return;
    setBusy(true);
    try {
      await endSlot(activeSlot.id, token);
      onRefresh();
    } catch {
      // error surfaced via toast by use-socket-toasts
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className={`rounded-lg border bg-background p-3 shadow-sm ${
        isOvertime ? 'ring-2 ring-red-400' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{visit.candidate.name}</p>
          {visit.position && (
            <p className="truncate text-xs text-muted-foreground">{visit.position}</p>
          )}
        </div>
        <Badge
          variant={isOvertime ? 'destructive' : 'secondary'}
          className="shrink-0 text-[10px]"
        >
          {visit.status.replace(/_/g, ' ')}
        </Badge>
      </div>

      {displaySlot && (
        <div className="mt-2 space-y-0.5 text-xs text-muted-foreground">
          <p>
            {displaySlot.room.name} · {formatTime(displaySlot.scheduledStart)}–
            {formatTime(displaySlot.scheduledEnd)}
          </p>
          {(visit.status === 'IN_INTERVIEW' || visit.status === 'OVERTIME') && activeSlot && (
            <p className={isOvertime ? 'font-medium text-red-500' : 'text-green-600'}>
              {formatCountdown(activeSlot.scheduledEnd, now)}
            </p>
          )}
        </div>
      )}

      <div className="mt-2 flex flex-wrap gap-1">
        {canArrive && (
          <Button size="sm" variant="outline" className="h-6 px-2 text-xs" onClick={() => onArrive(visit)}>
            <LogIn className="mr-1 h-3 w-3" />
            Check in
          </Button>
        )}
        {canVerify && !canStart && (
          <Button size="sm" className="h-6 px-2 text-xs" onClick={() => onVerify(visit)}>
            Verify
          </Button>
        )}
        {canStart && (
          <Button
            size="sm"
            variant="default"
            className="h-6 px-2 text-xs"
            disabled={busy}
            onClick={handleStart}
          >
            Start
          </Button>
        )}
        {canEnd && (
          <Button
            size="sm"
            variant="outline"
            className="h-6 px-2 text-xs"
            disabled={busy}
            onClick={handleEnd}
          >
            End slot
          </Button>
        )}
        {canCheckout && (
          <Button
            size="sm"
            variant="secondary"
            className="h-6 px-2 text-xs"
            onClick={() => onCheckout(visit)}
          >
            Checkout
          </Button>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------

export function SecurityDashboardPage() {
  const { user, accessToken } = useAuth();
  const socket = useSocket();
  const qc = useQueryClient();
  const now = useNow(5_000);

  const [search, setSearch] = useState('');
  const [qrOpen, setQrOpen] = useState(false);
  const [arriveVisit, setArriveVisit] = useState<SecurityVisit | null>(null);
  const [verifyVisit, setVerifyVisit] = useState<SecurityVisit | null>(null);
  const [checkoutVisit, setCheckoutVisit] = useState<SecurityVisit | null>(null);

  const locationId = user?.locationId ?? '';

  const { data: visits = [], isLoading } = useQuery<SecurityVisit[]>({
    queryKey: ['security-visits', locationId],
    queryFn: () => listTodayVisits(locationId, accessToken!),
    enabled: !!accessToken && !!locationId,
    refetchInterval: 60_000,
  });

  // Invalidate board on any real-time visit/slot update
  const invalidate = useCallback(
    () => void qc.invalidateQueries({ queryKey: ['security-visits', locationId] }),
    [qc, locationId],
  );

  useEffect(() => {
    if (!socket) return;
    const events = [
      SOCKET_EVENTS.VISIT_CREATED,
      SOCKET_EVENTS.VISIT_UPDATED,
      SOCKET_EVENTS.VISIT_ARRIVED,
      SOCKET_EVENTS.SLOT_EXPIRED,
      SOCKET_EVENTS.QUEUE_UPDATED,
    ] as const;
    for (const e of events) socket.on(e, invalidate);
    return () => { for (const e of events) socket.off(e, invalidate); };
  }, [socket, invalidate]);

  // Client-side filter for SEC-02
  const q = search.trim().toLowerCase();
  const filtered = q
    ? visits.filter(
        (v) =>
          v.candidate.name.toLowerCase().includes(q) ||
          (v.candidate.phone ?? '').toLowerCase().includes(q),
      )
    : visits;

  // Group into columns
  const columns: Record<Column, SecurityVisit[]> = {
    Expected: [],
    Arrived: [],
    'In Interview': [],
    Overtime: [],
    'Checked Out': [],
  };
  for (const v of filtered) {
    const col = STATUS_COLUMN[v.status];
    if (col) columns[col].push(v);
  }

  function handleQrFound(visit: SecurityVisit) {
    setQrOpen(false);
    if (visit.status === 'SCHEDULED') setArriveVisit(visit);
    else if (visit.status === 'ARRIVED' || visit.status === 'CHECKED_IN') setVerifyVisit(visit);
  }

  return (
    <div className="space-y-4">
      {/* Header bar */}
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">Security Queue Board</h1>
        <span className="text-sm text-muted-foreground">
          {new Date().toLocaleDateString('en-IN', {
            weekday: 'long',
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            timeZone: 'Asia/Kolkata',
          })}
        </span>
        <div className="ml-auto flex items-center gap-2">
          {/* SEC-02 search */}
          <div className="relative">
            <Search className="absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              placeholder="Search name or phone…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-8 rounded-md border bg-background pl-7 pr-3 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
            />
          </div>
          {/* SEC-03 QR scan */}
          <Button size="sm" variant="outline" onClick={() => setQrOpen(true)}>
            <QrCode className="mr-1.5 h-4 w-4" />
            Scan QR
          </Button>
        </div>
      </div>

      {isLoading && (
        <p className="text-sm text-muted-foreground">Loading today's visits…</p>
      )}

      {/* Kanban columns */}
      <div className="grid grid-cols-5 gap-3">
        {COLUMNS.map((col) => (
          <div key={col} className={`rounded-lg border-t-4 bg-muted/40 p-3 ${COLUMN_STYLES[col]}`}>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {col}
              </span>
              <span className="rounded-full bg-background px-1.5 py-0.5 text-xs font-medium">
                {columns[col].length}
              </span>
            </div>
            <div className="space-y-2">
              {columns[col].map((v) => (
                <VisitCard
                  key={v.id}
                  visit={v}
                  now={now}
                  token={accessToken!}
                  onArrive={setArriveVisit}
                  onVerify={setVerifyVisit}
                  onCheckout={setCheckoutVisit}
                  onRefresh={invalidate}
                />
              ))}
              {columns[col].length === 0 && (
                <p className="py-4 text-center text-xs text-muted-foreground">Empty</p>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Modals / drawers */}
      {qrOpen && (
        <QrScanModal
          token={accessToken!}
          onFound={handleQrFound}
          onClose={() => setQrOpen(false)}
        />
      )}
      {arriveVisit && (
        <ArriveDrawer
          visit={arriveVisit}
          token={accessToken!}
          onDone={(updated) => {
            setArriveVisit(null);
            invalidate();
            if (updated) setVerifyVisit(updated);
          }}
          onClose={() => setArriveVisit(null)}
        />
      )}
      {verifyVisit && (
        <VerifyDrawer
          visit={verifyVisit}
          token={accessToken!}
          onDone={() => {
            setVerifyVisit(null);
            invalidate();
          }}
          onClose={() => setVerifyVisit(null)}
        />
      )}
      {checkoutVisit && (
        <CheckoutDrawer
          visit={checkoutVisit}
          token={accessToken!}
          onDone={() => {
            setCheckoutVisit(null);
            invalidate();
          }}
          onClose={() => setCheckoutVisit(null)}
        />
      )}
    </div>
  );
}
