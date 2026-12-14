import { createBrowserRouter, Navigate, type RouteObject } from 'react-router-dom';
import { AppLayout } from './layout';
import { ProtectedRoute } from '@/components/layout/ProtectedRoute';
import { LoginPage } from '@/pages/LoginPage';
import { WaitingForAccessPage } from '@/pages/WaitingForAccessPage';
import { UnauthorizedPage } from '@/pages/UnauthorizedPage';
import { AuthCallbackPage } from '@/pages/auth/AuthCallbackPage';
import { SecurityDashboardPage } from '@/pages/security/SecurityDashboardPage';
import { InterviewerPortalPage } from '@/pages/interviewer/InterviewerPortalPage';
import { AdminDashboardPage } from '@/pages/admin/AdminDashboardPage';
import { SystemStatusPage } from '@/features/system/SystemStatusPage';
import { MyVisitsPage } from '@/features/visits/MyVisitsPage';
import { ScheduleVisitPage } from '@/features/visits/ScheduleVisitPage';

export const routes: RouteObject[] = [
  { path: '/login', element: <LoginPage /> },
  { path: '/waiting', element: <WaitingForAccessPage /> },
  { path: '/unauthorized', element: <UnauthorizedPage /> },
  { path: '/auth/callback', element: <AuthCallbackPage /> },
  {
    element: <AppLayout />,
    children: [
      { index: true, element: <SystemStatusPage /> },
      {
        element: <ProtectedRoute allowedRoles={['SECURITY']} />,
        children: [{ path: 'security', element: <SecurityDashboardPage /> }],
      },
      {
        element: <ProtectedRoute allowedRoles={['TA']} />,
        children: [
          { path: 'ta', element: <Navigate to="/ta/visits" replace /> },
          { path: 'ta/visits', element: <MyVisitsPage /> },
          { path: 'ta/schedule', element: <ScheduleVisitPage /> },
        ],
      },
      {
        element: <ProtectedRoute allowedRoles={['INTERVIEWER']} />,
        children: [{ path: 'interviewer', element: <InterviewerPortalPage /> }],
      },
      {
        element: <ProtectedRoute allowedRoles={['ADMIN']} />,
        children: [{ path: 'admin', element: <AdminDashboardPage /> }],
      },
    ],
  },
];

export const router = createBrowserRouter(routes);
