import { api } from '@/lib/api-client';

export interface ExtendSlotResponse {
  success: boolean;
  slotId: string;
  newEnd: string;
  version: number;
}

export function extendSlot(slotId: string, reason: string | undefined, token: string) {
  return api.post<ExtendSlotResponse>(
    `/slots/${slotId}/extend`,
    reason ? { reason } : {},
    token,
  );
}
