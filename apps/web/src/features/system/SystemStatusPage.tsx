import { useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { fetchReadiness } from './api';

export function SystemStatusPage() {
  const { data, error, isPending, isFetching, refetch } = useQuery({
    queryKey: ['system', 'readiness'],
    queryFn: ({ signal }) => fetchReadiness(signal),
    refetchInterval: 15_000,
  });

  return (
    <Card className="max-w-xl">
      <CardHeader>
        <CardTitle>System status</CardTitle>
        <CardDescription>Readiness of the API and its dependencies.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {isPending && <p className="text-sm text-muted-foreground">Checking…</p>}

        {error && (
          <p role="alert" className="text-sm text-destructive">
            API unreachable: {error.message}
          </p>
        )}

        {data && (
          <>
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium">API</span>
              <Badge variant={data.status === 'ready' ? 'default' : 'destructive'}>
                {data.status === 'ready' ? 'Ready' : 'Not ready'}
              </Badge>
            </div>
            <ul className="divide-y rounded-md border">
              {Object.entries(data.checks).map(([name, status]) => (
                <li key={name} className="flex items-center justify-between px-4 py-2 text-sm">
                  <span className="capitalize">{name}</span>
                  <Badge variant={status === 'up' ? 'secondary' : 'destructive'}>{status}</Badge>
                </li>
              ))}
            </ul>
          </>
        )}

        <Button variant="outline" size="sm" onClick={() => void refetch()} disabled={isFetching}>
          <RefreshCw className={isFetching ? 'animate-spin' : undefined} />
          Refresh
        </Button>
      </CardContent>
    </Card>
  );
}
