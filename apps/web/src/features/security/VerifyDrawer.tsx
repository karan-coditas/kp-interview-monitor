import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { X, Loader2, CheckCircle2, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { verifyVisit, type SecurityVisit, type VerifyInput } from './api';
import { ApiError } from '@/lib/api-client';

interface Props {
  visit: SecurityVisit;
  token: string;
  onDone: () => void;
  onClose: () => void;
}

type Action = 'approve' | 'deny' | null;
type MatchResult = 'MATCH' | 'NO_MATCH' | null;

function PhotoFrame({ label, photoKey }: { label: string; photoKey?: string | null }) {
  if (!photoKey) {
    return (
      <div className="flex aspect-square w-full items-center justify-center rounded-lg bg-muted text-xs text-muted-foreground">
        {label}<br />No photo
      </div>
    );
  }
  // Photos are served via MinIO pre-signed URL; for now show via /api/v1/uploads/view/:key if available,
  // otherwise display key name as placeholder. The real implementation uses the presign GET endpoint.
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <div className="aspect-square w-full overflow-hidden rounded-lg bg-muted">
        <img
          src={`/api/v1/uploads/view/${encodeURIComponent(photoKey)}`}
          alt={label}
          className="h-full w-full object-cover"
          onError={(e) => {
            (e.target as HTMLImageElement).style.display = 'none';
          }}
        />
      </div>
    </div>
  );
}

export function VerifyDrawer({ visit, token, onDone, onClose }: Props) {
  const [action, setAction] = useState<Action>(null);
  const [matchResult, setMatchResult] = useState<MatchResult>(null);
  const [idConfirmed, setIdConfirmed] = useState(false);
  const [privacyConfirmed, setPrivacyConfirmed] = useState(false);
  const [badgeHandedOver, setBadgeHandedOver] = useState(false);
  const [denyReason, setDenyReason] = useState('');

  const verifyMutation = useMutation({
    mutationFn: () => {
      if (!action || !matchResult) throw new Error('Incomplete form');
      const body: VerifyInput = {
        action,
        matchResult,
        privacyConfirmed: action === 'approve' ? privacyConfirmed : undefined,
        badgeHandedOver: action === 'approve' ? badgeHandedOver : undefined,
        denyReason: action === 'deny' ? denyReason : undefined,
      };
      return verifyVisit(visit.id, body, token);
    },
    onSuccess: () => {
      if (action === 'approve') {
        toast.success(`${visit.candidate.name} — entry approved, badge handed over`);
      } else {
        toast.warning(`${visit.candidate.name} — entry denied. TA has been notified.`);
      }
      onDone();
    },
    onError: (err) => {
      const msg = err instanceof ApiError
        ? (err.body as { message?: string })?.message ?? `Error ${err.status}`
        : 'Verification failed. Please try again.';
      toast.error(msg);
    },
  });

  const canSubmit =
    action !== null &&
    matchResult !== null &&
    idConfirmed &&
    (action === 'approve' || denyReason.trim().length > 0);

  const referencePhotoKey = visit.candidate.photoKey ?? null;
  const gatePhotoKey = visit.gatePhotoKey ?? null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center">
      <div className="w-full max-w-lg rounded-t-2xl bg-background p-6 shadow-xl sm:rounded-2xl overflow-y-auto max-h-[90vh]">
        {/* Header */}
        <div className="mb-4 flex items-start justify-between">
          <div>
            <h2 className="text-lg font-semibold">Identity Verification</h2>
            <p className="text-sm text-muted-foreground">{visit.candidate.name}</p>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Photo comparison */}
        <div className="grid grid-cols-2 gap-3">
          <PhotoFrame label="Reference photo" photoKey={referencePhotoKey} />
          <PhotoFrame label="Gate photo" photoKey={gatePhotoKey} />
        </div>

        {/* ID last 4 */}
        {visit.candidate.idLast4 && (
          <p className="mt-3 text-sm">
            ID last 4:{' '}
            <span className="font-mono font-semibold">****{visit.candidate.idLast4}</span>
          </p>
        )}

        {/* Checklist */}
        <div className="mt-4 space-y-2">
          {/* Photo match radio */}
          <p className="text-sm font-medium">Photo match</p>
          <div className="flex gap-3">
            {(['MATCH', 'NO_MATCH'] as const).map((v) => (
              <label key={v} className="flex cursor-pointer items-center gap-1.5 text-sm">
                <input
                  type="radio"
                  name="matchResult"
                  value={v}
                  checked={matchResult === v}
                  onChange={() => setMatchResult(v)}
                />
                {v === 'MATCH' ? 'Match ✓' : 'No match ✗'}
              </label>
            ))}
          </div>

          {/* ID confirmed */}
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={idConfirmed}
              onChange={(e) => setIdConfirmed(e.target.checked)}
            />
            ID last 4 confirmed
          </label>
        </div>

        {/* Approve / Deny choice */}
        <div className="mt-4 flex gap-2">
          <button
            onClick={() => setAction('approve')}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg border py-2 text-sm font-medium transition-colors ${
              action === 'approve'
                ? 'border-green-500 bg-green-50 text-green-700 dark:bg-green-900/20'
                : 'hover:bg-muted'
            }`}
          >
            <CheckCircle2 className="h-4 w-4" />
            Approve entry
          </button>
          <button
            onClick={() => setAction('deny')}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg border py-2 text-sm font-medium transition-colors ${
              action === 'deny'
                ? 'border-red-500 bg-red-50 text-red-700 dark:bg-red-900/20'
                : 'hover:bg-muted'
            }`}
          >
            <XCircle className="h-4 w-4" />
            Deny entry
          </button>
        </div>

        {/* Approve extras */}
        {action === 'approve' && (
          <div className="mt-3 space-y-2">
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={privacyConfirmed}
                onChange={(e) => setPrivacyConfirmed(e.target.checked)}
              />
              Privacy notice shown to candidate
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={badgeHandedOver}
                onChange={(e) => setBadgeHandedOver(e.target.checked)}
              />
              Visitor badge handed over
            </label>
          </div>
        )}

        {/* Deny reason */}
        {action === 'deny' && (
          <textarea
            className="mt-3 w-full rounded-md border p-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
            rows={2}
            placeholder="Reason for denial (required)…"
            value={denyReason}
            onChange={(e) => setDenyReason(e.target.value)}
          />
        )}

        {/* Submit */}
        <Button
          className="mt-4 w-full"
          disabled={!canSubmit || verifyMutation.isPending}
          onClick={() => verifyMutation.mutate()}
          variant={action === 'deny' ? 'destructive' : 'default'}
        >
          {verifyMutation.isPending ? (
            <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Processing…</>
          ) : action === 'deny' ? (
            'Deny & Notify TA'
          ) : (
            'Confirm Entry'
          )}
        </Button>
      </div>
    </div>
  );
}
