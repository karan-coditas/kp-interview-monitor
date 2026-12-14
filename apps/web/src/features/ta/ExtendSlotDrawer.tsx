import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { extendSlot } from './api';

interface SlotInfo {
  id: string;
  slotNumber: number;
  scheduledEnd: string;
  room: { name: string };
}

interface Props {
  slot: SlotInfo;
  candidateName: string;
  token: string;
  onDone: () => void;
  onClose: () => void;
}

export function ExtendSlotDrawer({ slot, candidateName, token, onDone, onClose }: Props) {
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const currentEnd = new Date(slot.scheduledEnd).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  });
  const newEndDate = new Date(new Date(slot.scheduledEnd).getTime() + 15 * 60_000);
  const newEnd = newEndDate.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await extendSlot(slot.id, reason.trim() || undefined, token);
      onDone();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Extension failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center">
      <div className="w-full max-w-md rounded-t-2xl bg-background p-6 shadow-xl sm:rounded-2xl">
        <h2 className="mb-1 text-lg font-semibold">Extend slot — {candidateName}</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          Round {slot.slotNumber} · {slot.room.name}
        </p>

        <div className="mb-4 rounded-md bg-muted px-4 py-3 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Current end</span>
            <span className="font-medium">{currentEnd}</span>
          </div>
          <div className="mt-1 flex justify-between">
            <span className="text-muted-foreground">New end (+15 min)</span>
            <span className="font-medium text-green-600">{newEnd}</span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium">
              Reason <span className="text-muted-foreground">(optional)</span>
            </label>
            <textarea
              className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-ring"
              rows={2}
              placeholder="e.g. discussion still ongoing…"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}

          <div className="flex gap-2">
            <Button type="submit" disabled={loading} className="flex-1">
              {loading ? 'Extending…' : 'Extend +15 min'}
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
