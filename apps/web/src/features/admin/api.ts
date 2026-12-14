import { api } from '@/lib/api-client';

// --- Types ---

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: string | null;
  locationId: string | null;
  active: boolean;
}

export interface Room {
  id: string;
  locationId: string;
  name: string;
  capacity: number;
  active: boolean;
  location?: { name: string };
}

export interface Location {
  id: string;
  name: string;
  timezone: string;
  checkInWindowMins: number;
  graceMinutes: number;
  warningMinutes: number;
  defaultSlotMins: number;
  eodTime: string;
}

export interface FeedbackTemplate {
  id: string;
  name: string;
  criteria: Array<{ key: string; label: string; scale: number; description?: string }>;
  isDefault: boolean;
  isActive: boolean;
}

export interface AuditEntry {
  id: string;
  occurredAt: string;
  entity: string;
  entityId: string;
  action: string;
  before: unknown;
  after: unknown;
  actor: { name: string; email: string };
}

export interface AuditPage {
  total: number;
  page: number;
  pageSize: number;
  entries: AuditEntry[];
}

export interface LiveMetrics {
  expected: number;
  inLobby: number;
  inInterview: number;
  overtime: number;
  checkedOut: number;
  total: number;
}

export interface OvertimeSlot {
  slotId: string;
  candidateName: string;
  roomName: string;
  scheduledEnd: string;
  minutesOver: number;
}

export interface VisitSummaryPage {
  total: number;
  page: number;
  pageSize: number;
  visits: Array<{
    id: string;
    visitDate: string;
    status: string;
    position: string | null;
    candidate: { name: string; email: string };
    taOwner: { name: string };
    location: { name: string };
  }>;
}

export interface CabinUtilRow {
  roomId: string;
  roomName: string;
  date: string;
  usedMinutes: number;
}

export interface VisitEvent {
  id: string;
  visitId: string;
  event: string;
  actorId: string | null;
  actorRole: string | null;
  statusBefore: string | null;
  statusAfter: string | null;
  metadata: unknown;
  occurredAt: string;
  actor: { id: string; name: string; email: string } | null;
}

// --- Users ---

export const adminApi = {
  getUsers: (token: string) => api.get<AdminUser[]>('/admin/users', token),
  updateUser: (id: string, body: Partial<AdminUser>, token: string) =>
    api.patch<AdminUser>(`/admin/users/${id}`, body, token),
  setUserPassword: (id: string, password: string, token: string) =>
    api.post<void>(`/admin/users/${id}/set-password`, { password }, token),

  // Rooms
  getRooms: (token: string) => api.get<Room[]>('/admin/rooms', token),
  createRoom: (body: { name: string; capacity: number; locationId: string }, token: string) =>
    api.post<Room>('/admin/rooms', body, token),
  updateRoom: (id: string, body: Partial<Room>, token: string) =>
    api.patch<Room>(`/admin/rooms/${id}`, body, token),
  deleteRoom: (id: string, token: string) => api.delete<{ success: boolean }>(`/admin/rooms/${id}`, token),
  getRoomConflicts: (id: string, token: string) => api.get<unknown[]>(`/admin/rooms/${id}/conflicts`, token),

  // Locations
  getLocations: (token: string) => api.get<Location[]>('/admin/locations', token),
  updateLocationSettings: (id: string, body: Partial<Location>, token: string) =>
    api.patch<Location>(`/admin/locations/${id}/settings`, body, token),

  // Feedback templates
  getTemplates: (token: string) => api.get<FeedbackTemplate[]>('/admin/feedback-templates', token),
  createTemplate: (body: Omit<FeedbackTemplate, 'id' | 'isActive'>, token: string) =>
    api.post<FeedbackTemplate>('/admin/feedback-templates', body, token),
  updateTemplate: (id: string, body: Partial<FeedbackTemplate>, token: string) =>
    api.patch<FeedbackTemplate>(`/admin/feedback-templates/${id}`, body, token),
  deleteTemplate: (id: string, token: string) =>
    api.delete<{ success: boolean }>(`/admin/feedback-templates/${id}`, token),

  // Audit
  getAudit: (params: Record<string, string>, token: string) => {
    const q = new URLSearchParams(params).toString();
    return api.get<AuditPage>(`/admin/audit${q ? `?${q}` : ''}`, token);
  },

  // Metrics
  getLiveMetrics: (locationId: string | undefined, token: string) => {
    const q = locationId ? `?locationId=${locationId}` : '';
    return api.get<LiveMetrics>(`/admin/metrics/live${q}`, token);
  },
  getOvertimeSlots: (locationId: string | undefined, token: string) => {
    const q = locationId ? `?locationId=${locationId}` : '';
    return api.get<OvertimeSlot[]>(`/admin/metrics/overtime${q}`, token);
  },
  getVisitSummary: (params: Record<string, string>, token: string) => {
    const q = new URLSearchParams(params).toString();
    return api.get<VisitSummaryPage>(`/admin/metrics${q ? `?${q}` : ''}`, token);
  },
  getCabinUtilisation: (params: Record<string, string>, token: string) => {
    const q = new URLSearchParams(params).toString();
    return api.get<CabinUtilRow[]>(`/admin/metrics/cabin-utilisation${q ? `?${q}` : ''}`, token);
  },

  // Visit events (SM-04)
  getVisitEvents: (visitId: string, token: string) =>
    api.get<VisitEvent[]>(`/admin/events?visitId=${visitId}`, token),

  // CSV export URLs (opened directly in browser)
  exportVisitsUrl: (params: Record<string, string>) => {
    const q = new URLSearchParams(params).toString();
    return `/api/v1/admin/exports/visits.csv${q ? `?${q}` : ''}`;
  },
  exportAuditUrl: (params: Record<string, string>) => {
    const q = new URLSearchParams(params).toString();
    return `/api/v1/admin/exports/audit.csv${q ? `?${q}` : ''}`;
  },
};
