import { api } from '@/lib/api-client';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface RoundInput {
  roomId: string;
  interviewerId: string;
  scheduledStart: string; // ISO datetime
  scheduledEnd: string;
}

export interface CreateVisitInput {
  candidateId: string;
  visitDate: string; // YYYY-MM-DD
  position?: string;
  locationId?: string;
  rounds: RoundInput[];
}

export interface UpdateVisitInput {
  position?: string;
  visitDate?: string;
  rounds?: RoundInput[];
}

export interface SlotSummary {
  id: string;
  slotNumber: number;
  scheduledStart: string;
  scheduledEnd: string;
  status: string;
  room: { id: string; name: string };
}

export interface Visit {
  id: string;
  status: string;
  visitDate: string;
  position: string | null;
  inviteToken: string;
  candidate: { id: string; name: string; email: string; phone?: string };
  slots: SlotSummary[];
  _count?: { slots: number };
}

export interface CreateVisitResponse {
  visit: Visit;
  warnings: string[];
}

export interface Room {
  id: string;
  name: string;
  locationId: string;
  capacity: number;
}

export interface RoomAvailability {
  available: boolean;
  conflicts: Array<{
    id: string;
    scheduledStart: string;
    scheduledEnd: string;
  }>;
}

export interface CandidateResult {
  id: string;
  name: string;
  email: string;
  phone: string;
  idLast4: string | null;
}

export interface Interviewer {
  id: string;
  name: string;
  email: string;
  role: string;
}

// ---------------------------------------------------------------------------
// API calls
// ---------------------------------------------------------------------------

export function createVisit(input: CreateVisitInput, token: string) {
  return api.post<CreateVisitResponse>('/visits', input, token);
}

export function listVisits(
  params: { date?: string; status?: string; position?: string; owner?: string },
  token: string,
) {
  const qs = new URLSearchParams();
  if (params.date) qs.set('date', params.date);
  if (params.status) qs.set('status', params.status);
  if (params.position) qs.set('position', params.position);
  if (params.owner) qs.set('owner', params.owner);
  const query = qs.toString();
  return api.get<Visit[]>(`/visits${query ? `?${query}` : ''}`, token);
}

export function getVisit(id: string, token: string) {
  return api.get<Visit>(`/visits/${id}`, token);
}

export function updateVisit(id: string, input: UpdateVisitInput, token: string) {
  return api.patch<Visit>(`/visits/${id}`, input, token);
}

export function cancelVisit(id: string, reason: string, token: string) {
  return api.post<{ success: boolean }>(`/visits/${id}/cancel`, { reason }, token);
}

export function listRooms(token: string) {
  return api.get<Room[]>('/rooms', token);
}

export function checkRoomAvailability(
  params: { roomId: string; start: string; end: string; excludeSlotId?: string },
  token: string,
) {
  const qs = new URLSearchParams({ roomId: params.roomId, start: params.start, end: params.end });
  if (params.excludeSlotId) qs.set('excludeSlotId', params.excludeSlotId);
  return api.get<RoomAvailability>(`/rooms/availability?${qs.toString()}`, token);
}

export function searchCandidates(query: string, token: string) {
  return api.get<CandidateResult[]>(`/candidates?search=${encodeURIComponent(query)}`, token);
}

export function listInterviewers(token: string) {
  return api.get<Interviewer[]>('/visits/interviewers', token);
}
