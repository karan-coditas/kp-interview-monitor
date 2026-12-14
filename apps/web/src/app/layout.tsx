import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '@/lib/auth-context';
import { useSocketToasts } from '@/lib/use-socket-toasts';
import { useIdleTimeout } from '@/lib/use-idle-timeout';
import { NotificationBell } from '@/components/layout/NotificationBell';

function navCls({ isActive }: { isActive: boolean }) {
  return `text-sm font-medium transition-colors ${
    isActive ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
  }`;
}

function RoleNav() {
  const { user } = useAuth();
  if (!user?.role) return null;

  if (user.role === 'TA') {
    return (
      <nav className="ml-8 flex items-center gap-6">
        <NavLink to="/ta/visits" className={navCls}>My Visits</NavLink>
        <NavLink to="/ta/schedule" className={navCls}>Schedule</NavLink>
      </nav>
    );
  }
  if (user.role === 'SECURITY') {
    return (
      <nav className="ml-8 flex items-center gap-6">
        <NavLink to="/security" className={navCls}>Queue</NavLink>
      </nav>
    );
  }
  if (user.role === 'INTERVIEWER') {
    return (
      <nav className="ml-8 flex items-center gap-6">
        <NavLink to="/interviewer" className={navCls}>My Interviews</NavLink>
      </nav>
    );
  }
  if (user.role === 'ADMIN') {
    return (
      <nav className="ml-8 flex items-center gap-6">
        <NavLink to="/admin" className={navCls}>Dashboard</NavLink>
      </nav>
    );
  }
  return null;
}

function LayoutContent() {
  const { user } = useAuth();
  useSocketToasts();
  useIdleTimeout();

  return (
    <div className="min-h-screen bg-muted/40">
      <header className="border-b bg-background">
        <div className="mx-auto flex h-14 max-w-6xl items-center px-6">
          <span className="font-semibold tracking-tight">IVMS</span>
          <span className="ml-2 text-sm text-muted-foreground">
            Interview Visitor Management System
          </span>
          <RoleNav />
          {user && (
            <div className="ml-auto flex items-center gap-3">
              <NotificationBell />
              <span className="text-xs text-muted-foreground">{user.name}</span>
              <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium">
                {user.role ?? 'No role'}
              </span>
            </div>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-8">
        <Outlet />
      </main>
    </div>
  );
}

export function AppLayout() {
  return <LayoutContent />;
}
