import { createBrowserRouter, type RouteObject } from 'react-router-dom';
import { SystemStatusPage } from '@/features/system/SystemStatusPage';
import { AppLayout } from './layout';

/** Role-gated feature routes are added per module (TA, Security, Interviewer, Admin). */
export const routes: RouteObject[] = [
  {
    element: <AppLayout />,
    children: [{ index: true, element: <SystemStatusPage /> }],
  },
];

export const router = createBrowserRouter(routes);
