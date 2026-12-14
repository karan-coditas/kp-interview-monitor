import { api } from '@/lib/api-client';

export interface MySlot {
  id: string;
  slotNumber: number;
  status: string;
  scheduledStart: string;
  scheduledEnd: string;
  actualStartAt: string | null;
  actualEndAt: string | null;
  roomName: string;
  jobPosition: string | null;
  hasFeedback: boolean;
  visitId: string;
}

export interface FeedbackCriterion {
  score: number;
  comment?: string;
}

export interface FeedbackInput {
  recommendation: 'STRONG_YES' | 'YES' | 'MAYBE' | 'NO' | 'STRONG_NO';
  rating?: number;
  criteria: Record<string, FeedbackCriterion>;
  notes?: string;
  templateId?: string;
}

export interface FeedbackTemplate {
  id: string;
  name: string;
  criteria: Array<{ key: string; label: string; scale: number; description?: string }>;
  isDefault: boolean;
}

export interface FeedbackRow {
  id: string;
  recommendation: string;
  rating: number | null;
  criteria: Record<string, FeedbackCriterion>;
  notes: string | null;
  submittedAt: string;
  updatedAt: string;
  interviewer: { name: string; email: string };
}

export function getMySlots(date: string | undefined, token: string) {
  const q = date ? `?date=${date}` : '';
  return api.get<MySlot[]>(`/interviewer/slots${q}`, token);
}

export function submitFeedback(slotId: string, payload: FeedbackInput, token: string) {
  return api.post<FeedbackRow>(`/slots/${slotId}/feedback`, payload, token);
}

export function updateFeedback(slotId: string, payload: Partial<FeedbackInput>, token: string) {
  return api.patch<FeedbackRow>(`/slots/${slotId}/feedback`, payload, token);
}

export function getSlotFeedback(slotId: string, token: string) {
  return api.get<FeedbackRow[]>(`/slots/${slotId}/feedback`, token);
}

export function getDefaultTemplate(token: string) {
  return api.get<FeedbackTemplate[]>(`/admin/feedback-templates?default=true`, token);
}
