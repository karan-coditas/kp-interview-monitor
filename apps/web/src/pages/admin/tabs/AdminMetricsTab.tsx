import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { toTimeString } from '@/lib/date-utils';
import { useAuth } from '@/lib/auth-context';
import { useSocket } from '@/lib/socket-context';
import { SOCKET_EVENTS } from '@ivms/shared';
import { adminApi } from '@/features/admin/api';

function StatTile({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className={`rounded-lg border p-4 ${color}`}>
      <p className="text-sm font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 text-3xl font-bold">{value}</p>
    </div>
  );
}

export function AdminMetricsTab() {
  const { accessToken } = useAuth();
  const socket = useSocket();
  const qc = useQueryClient();

  const { data: metrics } = useQuery({
    queryKey: ['admin-metrics-live'],
    queryFn: () => adminApi.getLiveMetrics(undefined, accessToken!),
    enabled: !!accessToken,
    refetchInterval: 60_000,
  });

  const { data: overtime } = useQuery({
    queryKey: ['admin-metrics-overtime'],
    queryFn: () => adminApi.getOvertimeSlots(undefined, accessToken!),
    enabled: !!accessToken,
    refetchInterval: 30_000,
  });

  // RPT-01: invalidate on metrics.tick socket event
  useEffect(() => {
    if (!socket) return;
    const handler = () => {
      qc.invalidateQueries({ queryKey: ['admin-metrics-live'] });
      qc.invalidateQueries({ queryKey: ['admin-metrics-overtime'] });
    };
    socket.on(SOCKET_EVENTS.METRICS_TICK, handler);
    return () => { socket.off(SOCKET_EVENTS.METRICS_TICK, handler); };
  }, [socket, qc]);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
        <StatTile label="Expected" value={metrics?.expected ?? 0} color="bg-blue-50" />
        <StatTile label="In Lobby" value={metrics?.inLobby ?? 0} color="bg-yellow-50" />
        <StatTile label="In Interview" value={metrics?.inInterview ?? 0} color="bg-purple-50" />
        <StatTile label="Overtime" value={metrics?.overtime ?? 0} color="bg-red-50" />
        <StatTile label="Checked Out" value={metrics?.checkedOut ?? 0} color="bg-green-50" />
      </div>

      {!!overtime?.length && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-destructive">
            Overtime Slots ({overtime.length})
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="pb-2 pr-4 font-medium">Candidate</th>
                  <th className="pb-2 pr-4 font-medium">Cabin</th>
                  <th className="pb-2 pr-4 font-medium">Ended At</th>
                  <th className="pb-2 font-medium">Over By</th>
                </tr>
              </thead>
              <tbody>
                {overtime.map((s) => (
                  <tr key={s.slotId} className="border-b last:border-0">
                    <td className="py-2 pr-4">{s.candidateName}</td>
                    <td className="py-2 pr-4">{s.roomName}</td>
                    <td className="py-2 pr-4 text-xs text-muted-foreground">
                      {toTimeString(new Date(s.scheduledEnd))}
                    </td>
                    <td className="py-2 font-semibold text-destructive">
                      {s.minutesOver} min
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
