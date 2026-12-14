import { api } from '@/lib/api-client';

export interface SecurityVisit {
  id: string;
  status: string;
  visitDate: string;
  position: string | null;
  arrivedAt?: string | null;
  gatePhotoKey?: string | null;
  candidate: {
    id: string;
    name: string;
    email: string;
    phone?: string | null;
    photoKey?: string | null;
    idLast4?: string | null;
  };
  slots: Array<{
    id: string;
    slotNumber: number;
    scheduledStart: string;
    scheduledEnd: string;
    status: string;
    room: { id: string; name: string };
  }>;
}

export interface ArriveInput {
  gatePhotoKey: string;
  overrideReason?: string;
}

export interface VerifyInput {
  action: 'approve' | 'deny';
  matchResult: 'MATCH' | 'NO_MATCH';
  privacyConfirmed?: boolean;
  badgeHandedOver?: boolean;
  denyReason?: string;
}

export interface PresignResponse {
  url: string;
  key: string;
}

export function listTodayVisits(locationId: string, token: string) {
  const today = new Date().toISOString().slice(0, 10);
  return api.get<SecurityVisit[]>(
    `/visits?date=${today}&location=${locationId}`,
    token,
  );
}

export function lookupByQr(qr: string, token: string) {
  return api.get<SecurityVisit>(`/visits/lookup?qr=${encodeURIComponent(qr)}`, token);
}

export function arriveVisit(visitId: string, body: ArriveInput, token: string) {
  return api.post<SecurityVisit>(`/visits/${visitId}/arrive`, body, token);
}

export function verifyVisit(visitId: string, body: VerifyInput, token: string) {
  return api.post<SecurityVisit>(`/visits/${visitId}/verify`, body, token);
}

export function presignUpload(type: 'gate' | 'reference', token: string) {
  return api.post<PresignResponse>('/uploads/presign', { type }, token);
}

export async function uploadToPresignedUrl(url: string, blob: Blob): Promise<void> {
  const res = await fetch(url, {
    method: 'PUT',
    body: blob,
    headers: { 'Content-Type': blob.type || 'image/jpeg' },
  });
  if (!res.ok) throw new Error(`Upload failed: ${res.status}`);
}

export interface CheckoutInput {
  early?: boolean;
  reason?: string;
  badgeReturned?: boolean;
}

export function startSlot(slotId: string, token: string) {
  return api.post<{ success: boolean }>(`/slots/${slotId}/start`, {}, token);
}

export function endSlot(slotId: string, token: string) {
  return api.post<{ success: boolean; nextSlotId: string | null }>(`/slots/${slotId}/end`, {}, token);
}

export function checkoutVisit(visitId: string, body: CheckoutInput, token: string) {
  return api.post<{ success: boolean }>(`/visits/${visitId}/checkout`, body, token);
}
