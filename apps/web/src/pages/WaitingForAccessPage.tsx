import { useAuth } from '@/lib/auth-context';

export function WaitingForAccessPage() {
  const { user, clearAuth } = useAuth();
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 text-center">
      <h1 className="text-2xl font-semibold">Waiting for Access</h1>
      <p className="max-w-sm text-muted-foreground">
        Your account (<strong>{user?.email}</strong>) has been created. An Admin will assign your
        role and location shortly.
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
