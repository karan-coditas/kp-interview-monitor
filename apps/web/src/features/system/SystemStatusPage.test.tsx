import { QueryClient } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Providers } from '@/app/providers';
import { SystemStatusPage } from './SystemStatusPage';

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <Providers queryClient={queryClient}>
      <SystemStatusPage />
    </Providers>,
  );
}

function mockFetch(status: number, body: unknown) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status })));
}

describe('SystemStatusPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows Ready when every dependency is up', async () => {
    mockFetch(200, {
      status: 'ready',
      checks: { database: 'up', redis: 'up' },
      timestamp: new Date().toISOString(),
    });
    renderPage();
    expect(await screen.findByText('Ready')).toBeInTheDocument();
    expect(screen.getByText('database')).toBeInTheDocument();
  });

  it('shows Not ready with the failing dependency on 503', async () => {
    mockFetch(503, {
      status: 'not_ready',
      checks: { database: 'up', redis: 'down' },
      timestamp: new Date().toISOString(),
    });
    renderPage();
    expect(await screen.findByText('Not ready')).toBeInTheDocument();
    expect(screen.getByText('down')).toBeInTheDocument();
  });

  it('shows an alert when the API is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Failed to fetch')));
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('Failed to fetch');
  });
});
