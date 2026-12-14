import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { subDaysString, todayString, toDayMonth, toDayMonthTimeSec } from '@/lib/date-utils';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { useAuth } from '@/lib/auth-context';
import { adminApi, type VisitEvent } from '@/features/admin/api';

function VisitTimeline({ visitId, onClose }: { visitId: string; onClose: () => void }) {
  const { accessToken } = useAuth();
  const { data: events, isLoading } = useQuery({
    queryKey: ['visit-events', visitId],
    queryFn: () => adminApi.getVisitEvents(visitId, accessToken!),
    enabled: !!accessToken,
  });

  return (
    <Sheet open onOpenChange={(v) => !v && onClose()}>
      <SheetContent className="w-full sm:max-w-lg overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Visit Timeline</SheetTitle>
        </SheetHeader>
        {isLoading ? (
          <p className="mt-4 text-sm text-muted-foreground">Loading…</p>
        ) : (
          <ol className="mt-6 relative border-l border-border ml-3 space-y-6">
            {events?.map((e: VisitEvent) => (
              <li key={e.id} className="ml-4">
                <div className="absolute -left-1.5 mt-1 h-3 w-3 rounded-full border border-background bg-primary" />
                <p className="text-xs text-muted-foreground">
                  {toDayMonthTimeSec(new Date(e.occurredAt))}
                  {e.actor && (
                    <span className="ml-1">· {e.actor.name}</span>
                  )}
                  {e.actorRole && (
                    <span className="ml-1 opacity-60">({e.actorRole})</span>
                  )}
                </p>
                <p className="mt-0.5 text-sm font-medium font-mono">{e.event}</p>
                {(e.statusBefore || e.statusAfter) && (
                  <div className="mt-1 flex items-center gap-2 text-xs">
                    {e.statusBefore && (
                      <Badge variant="outline">{e.statusBefore}</Badge>
                    )}
                    {e.statusBefore && e.statusAfter && <span>→</span>}
                    {e.statusAfter && (
                      <Badge>{e.statusAfter}</Badge>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}
      </SheetContent>
    </Sheet>
  );
}

function SimpleBarChart({ data }: { data: Array<{ label: string; value: number }> }) {
  if (!data.length) return null;
  const max = Math.max(...data.map((d) => d.value), 1);
  return (
    <div className="flex items-end gap-1 h-32 overflow-x-auto pb-6 pt-2">
      {data.map((d) => (
        <div key={d.label} className="flex flex-col items-center gap-1 min-w-[32px]">
          <div
            className="w-full bg-primary/70 rounded-t"
            style={{ height: `${(d.value / max) * 100}%` }}
            title={`${d.value} min`}
          />
          <span className="text-[10px] text-muted-foreground rotate-45 origin-left">
            {d.label.slice(5)}
          </span>
        </div>
      ))}
    </div>
  );
}

export function AdminReportsTab() {
  const { accessToken } = useAuth();
  const [from, setFrom] = useState(subDaysString(7));
  const [to, setTo] = useState(todayString());
  const [page, setPage] = useState(1);
  const [timelineVisitId, setTimelineVisitId] = useState<string | null>(null);

  const visitParams: Record<string, string> = { from, to, page: String(page) };
  const cabinParams: Record<string, string> = { from, to };

  const { data: visitData, isLoading: loadingVisits } = useQuery({
    queryKey: ['admin-visit-summary', visitParams],
    queryFn: () => adminApi.getVisitSummary(visitParams, accessToken!),
    enabled: !!accessToken,
  });

  const { data: cabinData } = useQuery({
    queryKey: ['admin-cabin-util', cabinParams],
    queryFn: () => adminApi.getCabinUtilisation(cabinParams, accessToken!),
    enabled: !!accessToken,
  });

  // Aggregate cabin utilisation per date for a simple chart
  const chartData = cabinData
    ? [...new Set(cabinData.map((r) => r.date))].sort().map((date) => ({
        label: date,
        value: cabinData.filter((r) => r.date === date).reduce((s, r) => s + r.usedMinutes, 0),
      }))
    : [];

  const totalPages = visitData ? Math.ceil(visitData.total / visitData.pageSize) : 1;

  return (
    <div className="space-y-6">
      {/* Date range filter */}
      <div className="flex gap-4 flex-wrap items-end">
        <div className="space-y-1">
          <Label>From</Label>
          <input
            type="date"
            className="rounded border border-border px-3 py-1.5 text-sm"
            value={from}
            onChange={(e) => { setFrom(e.target.value); setPage(1); }}
          />
        </div>
        <div className="space-y-1">
          <Label>To</Label>
          <input
            type="date"
            className="rounded border border-border px-3 py-1.5 text-sm"
            value={to}
            onChange={(e) => { setTo(e.target.value); setPage(1); }}
          />
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={() => window.open(adminApi.exportVisitsUrl({ from, to }), '_blank')}
        >
          Export Visits CSV
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => window.open(adminApi.exportAuditUrl({ from, to }), '_blank')}
        >
          Export Audit CSV
        </Button>
      </div>

      {/* Cabin utilisation chart */}
      {chartData.length > 0 && (
        <div className="rounded border p-4">
          <h3 className="mb-3 text-sm font-semibold">Cabin Utilisation (total min/day)</h3>
          <SimpleBarChart data={chartData} />
        </div>
      )}

      {/* Visit summary table */}
      <div>
        <h3 className="mb-3 text-sm font-semibold">Visit Summary</h3>
        {loadingVisits ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="pb-2 pr-4 font-medium">Date</th>
                    <th className="pb-2 pr-4 font-medium">Candidate</th>
                    <th className="pb-2 pr-4 font-medium">Position</th>
                    <th className="pb-2 pr-4 font-medium">Status</th>
                    <th className="pb-2 pr-4 font-medium">TA</th>
                    <th className="pb-2 font-medium">Timeline</th>
                  </tr>
                </thead>
                <tbody>
                  {visitData?.visits.map((v) => (
                    <tr key={v.id} className="border-b last:border-0">
                      <td className="py-2 pr-4 text-xs text-muted-foreground">
                        {toDayMonth(new Date(v.visitDate))}
                      </td>
                      <td className="py-2 pr-4">{v.candidate.name}</td>
                      <td className="py-2 pr-4 text-xs">{v.position ?? '—'}</td>
                      <td className="py-2 pr-4">
                        <Badge variant="outline" className="text-xs">
                          {v.status.replace(/_/g, ' ')}
                        </Badge>
                      </td>
                      <td className="py-2 pr-4 text-xs">{v.taOwner.name}</td>
                      <td className="py-2">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-6 px-2 text-xs"
                          onClick={() => setTimelineVisitId(v.id)}
                        >
                          View
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="mt-3 flex items-center justify-between">
                <span className="text-xs text-muted-foreground">
                  {visitData?.total} visits · page {page}/{totalPages}
                </span>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>
                    Previous
                  </Button>
                  <Button size="sm" variant="outline" disabled={page === totalPages} onClick={() => setPage(page + 1)}>
                    Next
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {timelineVisitId && (
        <VisitTimeline visitId={timelineVisitId} onClose={() => setTimelineVisitId(null)} />
      )}
    </div>
  );
}
