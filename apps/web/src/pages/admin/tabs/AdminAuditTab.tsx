import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toDayMonthTime } from '@/lib/date-utils';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/auth-context';
import { adminApi } from '@/features/admin/api';

export function AdminAuditTab() {
  const { accessToken } = useAuth();
  const [page, setPage] = useState(1);
  const [entity, setEntity] = useState('');
  const [action, setAction] = useState('');

  const params: Record<string, string> = { page: String(page), pageSize: '50' };
  if (entity) params.entity = entity;
  if (action) params.action = action;

  const { data, isLoading } = useQuery({
    queryKey: ['admin-audit', params],
    queryFn: () => adminApi.getAudit(params, accessToken!),
    enabled: !!accessToken,
  });

  const totalPages = data ? Math.ceil(data.total / data.pageSize) : 1;

  return (
    <div className="space-y-4">
      <div className="flex gap-3 flex-wrap">
        <input
          className="rounded border border-border px-3 py-1.5 text-sm"
          placeholder="Filter by entity (User, Room…)"
          value={entity}
          onChange={(e) => { setEntity(e.target.value); setPage(1); }}
        />
        <input
          className="rounded border border-border px-3 py-1.5 text-sm"
          placeholder="Filter by action (UPDATE, CREATE…)"
          value={action}
          onChange={(e) => { setAction(e.target.value); setPage(1); }}
        />
        <Button
          size="sm"
          variant="outline"
          onClick={() => window.open(adminApi.exportAuditUrl({}), '_blank')}
        >
          Export CSV
        </Button>
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th className="pb-2 pr-4 font-medium">Time</th>
                <th className="pb-2 pr-4 font-medium">Actor</th>
                <th className="pb-2 pr-4 font-medium">Entity</th>
                <th className="pb-2 pr-4 font-medium">Action</th>
              </tr>
            </thead>
            <tbody>
              {data?.entries.map((e) => (
                <tr key={e.id} className="border-b last:border-0">
                  <td className="py-2 pr-4 text-xs text-muted-foreground">
                    {toDayMonthTime(new Date(e.occurredAt))}
                  </td>
                  <td className="py-2 pr-4">{e.actor.name}</td>
                  <td className="py-2 pr-4">
                    <span className="font-mono text-xs">{e.entity}</span>
                  </td>
                  <td className="py-2 pr-4">
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs">{e.action}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <span className="text-sm text-muted-foreground">
            Page {page} of {totalPages} ({data?.total} entries)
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
    </div>
  );
}
