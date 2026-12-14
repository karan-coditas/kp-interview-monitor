import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth, type AuthUser } from '@/lib/auth-context';
import { api } from '@/lib/api-client';

export function AuthCallbackPage() {
  const [params] = useSearchParams();
  const { setAuth } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    const token = params.get('token');
    if (!token) {
      navigate('/login', { replace: true });
      return;
    }
    api
      .get<AuthUser>('/auth/me', token)
      .then((user) => {
        setAuth(user, token);
        const roleRoutes: Partial<Record<string, string>> = {
          ADMIN: '/admin',
          TA: '/ta',
          SECURITY: '/security',
          INTERVIEWER: '/interviewer',
        };
        const dest = (user.role && roleRoutes[user.role]) || '/waiting';
        navigate(dest, { replace: true });
      })
      .catch(() => navigate('/login', { replace: true }));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex h-screen items-center justify-center text-muted-foreground">
      Signing you in…
    </div>
  );
}
