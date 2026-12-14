import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { checkoutVisit, type SecurityVisit } from './api';

interface Props {
  visit: SecurityVisit;
  token: string;
  onDone: () => void;
  onClose: () => void;
}

export function CheckoutDrawer({ visit, token, onDone, onClose }: Props) {
  const [early, setEarly] = useState(false);
  const [reason, setReason] = useState('');
  const [badgeReturned, setBadgeReturned] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const hasActiveSlot = visit.slots.some(
    (s) => s.status === 'IN_INTERVIEW' || s.status === 'OVERTIME',
  );
  // If there is an active slot, force early checkout
  const mustBeEarly = hasActiveSlot;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const isEarly = early || mustBeEarly;
    if (isEarly && !reason.trim()) {
      setError('A reason is required for early checkout');
      return;
    }
    setError('');
    setLoading(true);
    try {
      await checkoutVisit(
        visit.id,
        { early: isEarly || undefined, reason: reason.trim() || undefined, badgeReturned },
        token,
      );
      onDone();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Checkout failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center">
      <div className="w-full max-w-md rounded-t-2xl bg-background p-6 shadow-xl sm:rounded-2xl">
        <h2 className="mb-1 text-lg font-semibold">Checkout — {visit.candidate.name}</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          {visit.position ?? 'Interview candidate'}
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Badge return */}
          <label className="flex cursor-pointer items-center gap-3">
            <input
              type="checkbox"
              className="h-4 w-4"
              checked={badgeReturned}
              onChange={(e) => setBadgeReturned(e.target.checked)}
            />
            <span className="text-sm">Badge returned</span>
          </label>

          {/* Early checkout toggle — hidden if forced */}
          {!mustBeEarly && (
            <label className="flex cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={early}
                onChange={(e) => setEarly(e.target.checked)}
              />
              <span className="text-sm">Early checkout (remaining rounds cancelled)</span>
            </label>
          )}

          {/* Reason — required for early */}
          {(early || mustBeEarly) && (
            <div>
              {mustBeEarly && (
                <p className="mb-1 text-xs font-medium text-amber-600">
                  An interview is in progress — early checkout required.
                </p>
              )}
              <label className="mb-1 block text-sm font-medium">
                Reason <span className="text-destructive">*</span>
              </label>
              <textarea
                className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                rows={3}
                placeholder="Enter reason for early checkout…"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
          )}

          {error && <p className="text-sm text-destructive">{error}</p>}

          <div className="flex gap-2 pt-1">
            <Button type="submit" disabled={loading} className="flex-1">
              {loading ? 'Checking out…' : 'Confirm checkout'}
            </Button>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
