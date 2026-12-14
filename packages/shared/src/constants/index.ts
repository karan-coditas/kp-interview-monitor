/** Every business endpoint lives under this prefix (BRD §11). */
export const API_PREFIX = 'api/v1';

/** BullMQ queue names shared by the API (producer) and worker (consumer). */
export const QUEUE_NAMES = {
  SYSTEM: 'system',
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];
