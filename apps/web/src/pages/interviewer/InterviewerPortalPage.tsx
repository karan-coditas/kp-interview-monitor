import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { todayString, tomorrowString, toTimeString } from '@/lib/date-utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/lib/auth-context';
import { getMySlots, type MySlot } from '@/features/interviewer/api';
import { FeedbackFormDrawer } from '@/features/interviewer/FeedbackFormDrawer';

const STATUS_BADGE: Record<string, string> = {
  SCHEDULED: 'bg-blue-100 text-blue-800',
  IN_INTERVIEW: 'bg-yellow-100 text-yellow-800',
  COMPLETED: 'bg-green-100 text-green-800',
  OVERTIME: 'bg-red-100 text-red-800',
};

function SlotCard({ slot, onFeedback }: { slot: MySlot; onFeedback: (s: MySlot) => void }) {
  const start = new Date(slot.scheduledStart);
  const end = new Date(slot.scheduledEnd);
  return (
    <div className="rounded-lg border bg-card p-4 shadow-sm space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">Round {slot.slotNumber}</span>
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_BADGE[slot.status] ?? 'bg-muted text-muted-foreground'}`}
        >
          {slot.status.replace(/_/g, ' ')}
        </span>
      </div>
      <div className="text-sm text-muted-foreground">
        {slot.jobPosition && <p className="font-medium text-foreground">{slot.jobPosition}</p>}
        <p>
          {toTimeString(start)} – {toTimeString(end)}
        </p>
        <p>Cabin: {slot.roomName}</p>
      </div>
      <div className="flex gap-2 pt-1">
        {slot.hasFeedback ? (
          <Button size="sm" variant="outline" onClick={() => onFeedback(slot)}>
            Edit Feedback
          </Button>
        ) : (
          <Button
            size="sm"
            onClick={() => onFeedback(slot)}
            disabled={slot.status === 'SCHEDULED'}
          >
            Submit Feedback
          </Button>
        )}
        {slot.hasFeedback && (
          <Badge variant="secondary" className="text-xs">
            Submitted
          </Badge>
        )}
      </div>
    </div>
  );
}

function SlotList({ date }: { date: string | undefined }) {
  const { accessToken } = useAuth();
  const [feedbackSlot, setFeedbackSlot] = useState<MySlot | null>(null);

  const { data: slots, isLoading } = useQuery({
    queryKey: ['interviewer-slots', date],
    queryFn: () => getMySlots(date, accessToken!),
    enabled: !!accessToken,
  });

  if (isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (!slots?.length) return <p className="text-sm text-muted-foreground">No interviews scheduled.</p>;

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {slots.map((s) => (
          <SlotCard key={s.id} slot={s} onFeedback={setFeedbackSlot} />
        ))}
      </div>
      {feedbackSlot && (
        <FeedbackFormDrawer
          slotId={feedbackSlot.id}
          open={!!feedbackSlot}
          onClose={() => setFeedbackSlot(null)}
        />
      )}
    </>
  );
}

export function InterviewerPortalPage() {
  const today = todayString();
  const tomorrow = tomorrowString();

  return (
    <div className="p-6 space-y-4">
      <h1 className="text-xl font-semibold">My Interviews</h1>
      <Tabs defaultValue="today">
        <TabsList>
          <TabsTrigger value="today">Today</TabsTrigger>
          <TabsTrigger value="upcoming">Tomorrow</TabsTrigger>
        </TabsList>
        <TabsContent value="today" className="pt-4">
          <SlotList date={today} />
        </TabsContent>
        <TabsContent value="upcoming" className="pt-4">
          <SlotList date={tomorrow} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
