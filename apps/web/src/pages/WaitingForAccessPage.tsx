import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '@/lib/api-client';
import { useAuth, type AuthUser } from '@/lib/auth-context';

export function WaitingForAccessPage() {
  const { user, clearAuth, setAuth } = useAuth();
  const [params] = useSearchParams();

  // On first load, the Google callback redirects here with ?token=... before the
  // auth context is populated. Bootstrap it so the page can show the user's email.
  useEffect(() => {
    const token = params.get('token');
    if (!token || user) return;
    api
      .get<AuthUser>('/auth/me', token)
      .then((u) => setAuth(u, token))
      .catch(() => {/* token invalid – page still renders without email */});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 text-center">
      <h1 className="text-2xl font-semibold">Waiting for Access</h1>
      <p className="max-w-sm text-muted-foreground">
        Your account{user?.email ? <> (<strong>{user.email}</strong>)</> : ''} has been created.
        An Admin will assign your role and location shortly.
      </p>
      <button
        onClick={clearAuth}
        className="text-sm text-muted-foreground underline underline-offset-2"
      >
        Sign out
      </button>
    </div>
  );
}
