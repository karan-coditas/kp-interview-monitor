import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Toaster } from '@/components/ui/sonner';
import { createQueryClient } from './query-client';
import { AuthProvider } from '@/lib/auth-context';
import { SocketProvider } from '@/lib/socket-context';

interface ProvidersProps {
  children: ReactNode;
  queryClient?: QueryClient;
}

export function Providers({ children, queryClient }: ProvidersProps) {
  const [client] = useState(() => queryClient ?? createQueryClient());
  return (
    <AuthProvider>
      <QueryClientProvider client={client}>
        <SocketProvider>
          {children}
          <Toaster richColors position="top-right" />
        </SocketProvider>
      </QueryClientProvider>
    </AuthProvider>
  );
}
