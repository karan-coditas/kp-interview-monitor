import { useEffect, useRef, useCallback } from 'react';
import { useAuth } from './auth-context';
import { api } from './api-client';

const IDLE_TIMEOUT_BY_ROLE: Record<string, number> = {
  SECURITY: 12 * 60 * 60_000, // 12 hours
  ADMIN: 12 * 60 * 60_000,
  TA: 30 * 60_000,             // 30 minutes
  INTERVIEWER: 30 * 60_000,
};

const EVENTS = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'] as const;

export function useIdleTimeout() {
  const { user, accessToken, clearAuth } = useAuth();
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const logout = useCallback(async () => {
    if (accessToken) {
      await api.post('/auth/logout', {}, accessToken).catch(() => null);
    }
    clearAuth();
  }, [accessToken, clearAuth]);

  const reset = useCallback(() => {
    if (!user?.role) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    const timeout = IDLE_TIMEOUT_BY_ROLE[user.role] ?? 30 * 60_000;
    timerRef.current = setTimeout(logout, timeout);
  }, [user?.role, logout]);

  useEffect(() => {
    if (!user) return;
    reset();
    for (const event of EVENTS) {
      window.addEventListener(event, reset, { passive: true });
    }
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      for (const event of EVENTS) {
        window.removeEventListener(event, reset);
      }
    };
  }, [user, reset]);
}
