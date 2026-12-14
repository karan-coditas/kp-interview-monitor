import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Plus, Trash2, Loader2, AlertTriangle, Info } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  createVisit,
  updateVisit,
  getVisit,
  listRooms,
  listInterviewers,
  checkRoomAvailability,
  searchCandidates,
  type RoundInput,
  type CandidateResult,
  type Room,
  type Interviewer,
} from './api';

// ---------------------------------------------------------------------------
// Round state
// ---------------------------------------------------------------------------

interface Round extends RoundInput {
  _id: string; // local key
  _roomClash: boolean;
}

function emptyRound(): Round {
  const now = new Date();
  now.setMinutes(0, 0, 0);
  const start = new Date(now.getTime() + 60 * 60 * 1000);
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  return {
    _id: crypto.randomUUID(),
    roomId: '',
    interviewerId: '',
    scheduledStart: start.toISOString().slice(0, 16),
    scheduledEnd: end.toISOString().slice(0, 16),
    _roomClash: false,
  };
}

// ---------------------------------------------------------------------------
// Candidate search combo
// ---------------------------------------------------------------------------

function CandidateSearch({
  token,
  value,
  onChange,
}: {
  token: string;
  value: CandidateResult | null;
  onChange: (c: CandidateResult | null) => void;
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<CandidateResult[]>([]);
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const search = useCallback(
    (q: string) => {
      if (timer.current) clearTimeout(timer.current);
      if (!q.trim() || q.length < 2) { setResults([]); return; }
      timer.current = setTimeout(async () => {
        try {
          const r = await searchCandidates(q, token);
          setResults(r);
          setOpen(true);
        } catch { /* ignore */ }
      }, 300);
    },
    [token],
  );

  if (value) {
    return (
      <div className="flex items-center justify-between rounded-md border bg-muted px-3 py-2 text-sm">
        <span>
          <strong>{value.name}</strong> — {value.email}
        </span>
        <button
          type="button"
          className="ml-2 text-muted-foreground hover:text-foreground"
          onClick={() => { onChange(null); setQuery(''); }}
        >
          ✕
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <input
        className="w-full rounded-md border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
        placeholder="Search by name, email or phone…"
        value={query}
        onChange={(e) => { setQuery(e.target.value); search(e.target.value); }}
        onFocus={() => results.length > 0 && setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
      />
      {open && results.length > 0 && (
        <ul className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-md border bg-background shadow-md">
          {results.map((c) => (
            <li
              key={c.id}
              className="cursor-pointer px-3 py-2 text-sm hover:bg-muted"
              onMouseDown={() => { onChange(c); setOpen(false); setQuery(''); }}
            >
              <span className="font-medium">{c.name}</span>
              <span className="ml-2 text-muted-foreground">{c.email}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Round card
// ---------------------------------------------------------------------------

function RoundCard({
  round,
  index,
  rooms,
  interviewers,
  token,
  onChange,
  onRemove,
  canRemove,
}: {
  round: Round;
  index: number;
  rooms: Room[];
  interviewers: Interviewer[];
  token: string;
  onChange: (r: Round) => void;
  onRemove: () => void;
  canRemove: boolean;
}) {
  const clashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const checkClash = useCallback(
    (roomId: string, start: string, end: string) => {
      if (!roomId || !start || !end || end <= start) return;
      if (clashTimer.current) clearTimeout(clashTimer.current);
      clashTimer.current = setTimeout(async () => {
        try {
          const r = await checkRoomAvailability(
            { roomId, start: new Date(start).toISOString(), end: new Date(end).toISOString() },
            token,
          );
          onChange({ ...round, roomId, scheduledStart: start, scheduledEnd: end, _roomClash: !r.available });
        } catch { /* ignore */ }
      }, 500);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [token, round],
  );

  return (
    <div className="rounded-lg border bg-card p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-sm font-semibold">Round {index + 1}</span>
        {canRemove && (
          <Button type="button" variant="ghost" size="icon-sm" onClick={onRemove}>
            <Trash2 className="text-destructive" />
          </Button>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {/* Room */}
        <div>
          <label className="mb-1 block text-xs font-medium">Room / Cabin</label>
          <select
            className="w-full rounded-md border bg-background px-3 py-2 text-sm"
            value={round.roomId}
            onChange={(e) => {
              const v = { ...round, roomId: e.target.value, _roomClash: false };
              onChange(v);
              checkClash(e.target.value, round.scheduledStart, round.scheduledEnd);
            }}
          >
            <option value="">Select room…</option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
          {round._roomClash && (
            <p className="mt-1 flex items-center gap-1 text-xs text-destructive">
              <AlertTriangle className="size-3" /> Room already booked at this time
            </p>
          )}
        </div>

        {/* Interviewer */}
        <div>
          <label className="mb-1 block text-xs font-medium">Interviewer</label>
          <select
            className="w-full rounded-md border bg-background px-3 py-2 text-sm"
            value={round.interviewerId}
            onChange={(e) => onChange({ ...round, interviewerId: e.target.value })}
          >
            <option value="">Select interviewer…</option>
            {interviewers.map((i) => (
              <option key={i.id} value={i.id}>{i.name}</option>
            ))}
          </select>
        </div>

        {/* Start */}
        <div>
          <label className="mb-1 block text-xs font-medium">Start time</label>
          <input
            type="datetime-local"
            className="w-full rounded-md border bg-background px-3 py-2 text-sm"
            value={round.scheduledStart}
            onChange={(e) => {
              const v = { ...round, scheduledStart: e.target.value, _roomClash: false };
              onChange(v);
              checkClash(round.roomId, e.target.value, round.scheduledEnd);
            }}
          />
        </div>

        {/* End */}
        <div>
          <label className="mb-1 block text-xs font-medium">End time</label>
          <input
            type="datetime-local"
            className="w-full rounded-md border bg-background px-3 py-2 text-sm"
            value={round.scheduledEnd}
            onChange={(e) => {
              const v = { ...round, scheduledEnd: e.target.value, _roomClash: false };
              onChange(v);
              checkClash(round.roomId, round.scheduledStart, e.target.value);
            }}
          />
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------

export function ScheduleVisitPage() {
  const { accessToken, user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const editId = searchParams.get('edit');
  const isEdit = !!editId;

  const [candidate, setCandidate] = useState<CandidateResult | null>(null);
  const [visitDate, setVisitDate] = useState(new Date().toISOString().slice(0, 10));
  const [position, setPosition] = useState('');
  const [rounds, setRounds] = useState<Round[]>([emptyRound()]);
  const [warnings, setWarnings] = useState<string[]>([]);

  // Load rooms and interviewers
  const { data: rooms = [] } = useQuery({
    queryKey: ['rooms'],
    queryFn: () => listRooms(accessToken!),
    enabled: !!accessToken,
  });
  const { data: interviewers = [] } = useQuery({
    queryKey: ['interviewers'],
    queryFn: () => listInterviewers(accessToken!),
    enabled: !!accessToken,
  });

  // Load existing visit for edit mode
  const { data: existingVisit } = useQuery({
    queryKey: ['visit', editId],
    queryFn: () => getVisit(editId!, accessToken!),
    enabled: !!editId && !!accessToken,
  });

  useEffect(() => {
    if (!existingVisit) return;
    setVisitDate((existingVisit.visitDate as string).slice(0, 10));
    setPosition(existingVisit.position ?? '');
    // Candidate
    const c = existingVisit.candidate;
    setCandidate({ id: c.id, name: c.name, email: c.email, phone: '', idLast4: null });
    // Rounds
    if (existingVisit.slots?.length) {
      setRounds(
        existingVisit.slots.map((s) => ({
          _id: crypto.randomUUID(),
          roomId: s.room.id,
          interviewerId: '',
          scheduledStart: s.scheduledStart.toString().slice(0, 16),
          scheduledEnd: s.scheduledEnd.toString().slice(0, 16),
          _roomClash: false,
        })),
      );
    }
  }, [existingVisit]);

  const createMutation = useMutation({
    mutationFn: () =>
      createVisit(
        {
          candidateId: candidate!.id,
          visitDate,
          position: position || undefined,
          locationId: user?.locationId ?? undefined,
          rounds: rounds.map(({ roomId, interviewerId, scheduledStart, scheduledEnd }) => ({
            roomId,
            interviewerId,
            scheduledStart: new Date(scheduledStart).toISOString(),
            scheduledEnd: new Date(scheduledEnd).toISOString(),
          })),
        },
        accessToken!,
      ),
    onSuccess: (res) => {
      if (res.warnings?.length) setWarnings(res.warnings);
      toast.success('Visit scheduled! Invite email sent to candidate.');
      void navigate('/ta/visits');
    },
    onError: (err: Error) => toast.error(err.message ?? 'Failed to schedule visit'),
  });

  const updateMutation = useMutation({
    mutationFn: () =>
      updateVisit(
        editId!,
        {
          position: position || undefined,
          visitDate,
          rounds: rounds.map(({ roomId, interviewerId, scheduledStart, scheduledEnd }) => ({
            roomId,
            interviewerId,
            scheduledStart: new Date(scheduledStart).toISOString(),
            scheduledEnd: new Date(scheduledEnd).toISOString(),
          })),
        },
        accessToken!,
      ),
    onSuccess: () => {
      toast.success('Visit updated.');
      void navigate('/ta/visits');
    },
    onError: (err: Error) => toast.error(err.message ?? 'Failed to update visit'),
  });

  const hasClash = rounds.some((r) => r._roomClash);
  const isValid =
    !!candidate &&
    !!visitDate &&
    rounds.length > 0 &&
    rounds.every((r) => r.roomId && r.interviewerId && r.scheduledStart && r.scheduledEnd) &&
    !hasClash;

  const isPending = createMutation.isPending || updateMutation.isPending;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (isEdit) updateMutation.mutate();
    else createMutation.mutate();
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-xl font-semibold">{isEdit ? 'Edit visit' : 'Schedule a visit'}</h1>

      <form onSubmit={submit} className="space-y-6">
        {/* Candidate */}
        <Card>
          <CardHeader><CardTitle className="text-base">Candidate</CardTitle></CardHeader>
          <CardContent>
            <CandidateSearch token={accessToken!} value={candidate} onChange={setCandidate} />
            {!candidate && (
              <p className="mt-2 text-xs text-muted-foreground">
                Search for an existing candidate. If they're not listed,{' '}
                <a href="#" className="underline">create one first</a>.
              </p>
            )}
          </CardContent>
        </Card>

        {/* Visit details */}
        <Card>
          <CardHeader><CardTitle className="text-base">Visit details</CardTitle></CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium">Visit date</label>
              <input
                type="date"
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                value={visitDate}
                min={new Date().toISOString().slice(0, 10)}
                onChange={(e) => setVisitDate(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">
                Position <span className="text-muted-foreground">(optional)</span>
              </label>
              <input
                type="text"
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                value={position}
                onChange={(e) => setPosition(e.target.value)}
                placeholder="e.g. Senior Backend Engineer"
              />
            </div>
          </CardContent>
        </Card>

        {/* Rounds */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Interview rounds</h2>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setRounds((prev) => [...prev, emptyRound()])}
            >
              <Plus /> Add round
            </Button>
          </div>

          {rounds.map((round, idx) => (
            <RoundCard
              key={round._id}
              round={round}
              index={idx}
              rooms={rooms}
              interviewers={interviewers}
              token={accessToken!}
              onChange={(updated) =>
                setRounds((prev) => prev.map((r) => (r._id === updated._id ? updated : r)))
              }
              onRemove={() => setRounds((prev) => prev.filter((r) => r._id !== round._id))}
              canRemove={rounds.length > 1}
            />
          ))}
        </div>

        {/* Warnings */}
        {warnings.length > 0 && (
          <div className="rounded-md border border-amber-300 bg-amber-50 p-3">
            {warnings.map((w, i) => (
              <p key={i} className="flex items-center gap-1.5 text-sm text-amber-800">
                <Info className="size-4 shrink-0" /> {w}
              </p>
            ))}
          </div>
        )}

        <Button type="submit" disabled={!isValid || isPending} className="w-full">
          {isPending && <Loader2 className="animate-spin" />}
          {isEdit ? 'Save changes' : 'Schedule visit & send invite'}
        </Button>
      </form>
    </div>
  );
}
