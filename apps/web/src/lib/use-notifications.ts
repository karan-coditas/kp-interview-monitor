import { useEffect } from 'react';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { SOCKET_EVENTS } from '@ivms/shared';
import { useAuth } from './auth-context';
import { useSocket } from './socket-context';
import { api } from './api-client';

export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body?: string | null;
  readAt?: string | null;
  createdAt: string;
  metadata?: Record<string, unknown> | null;
}

interface NotificationsResponse {
  items: NotificationItem[];
  unreadCount: number;
}

const EVENTS_THAT_TRIGGER_REFRESH = [
  SOCKET_EVENTS.VISIT_ARRIVED,
  SOCKET_EVENTS.SLOT_WARNING,
  SOCKET_EVENTS.SLOT_EXPIRED,
  SOCKET_EVENTS.SLOT_EXTENDED,
] as const;

export function useNotifications() {
  const { accessToken } = useAuth();
  const socket = useSocket();
  const qc = useQueryClient();

  const query = useQuery<NotificationsResponse>({
    queryKey: ['notifications'],
    queryFn: () => api.get<NotificationsResponse>('/notifications', accessToken ?? undefined),
    enabled: !!accessToken,
    staleTime: 30_000,
  });

  // Invalidate on socket events that may create new notifications
  useEffect(() => {
    if (!socket) return;
    const invalidate = () => void qc.invalidateQueries({ queryKey: ['notifications'] });
    for (const event of EVENTS_THAT_TRIGGER_REFRESH) socket.on(event, invalidate);
    return () => {
      for (const event of EVENTS_THAT_TRIGGER_REFRESH) socket.off(event, invalidate);
    };
  }, [socket, qc]);

  const markRead = useMutation({
    mutationFn: (id: string) =>
      api.patch(`/notifications/${id}/read`, {}, accessToken ?? undefined),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const markAllRead = useMutation({
    mutationFn: () =>
      api.patch('/notifications/read-all', {}, accessToken ?? undefined),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });

  return {
    items: query.data?.items ?? [],
    unreadCount: query.data?.unreadCount ?? 0,
    isLoading: query.isLoading,
    markRead: markRead.mutate,
    markAllRead: markAllRead.mutate,
  };
}
