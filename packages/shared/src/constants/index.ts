/** Every business endpoint lives under this prefix (BRD §11). */
export const API_PREFIX = 'api/v1';

/** BullMQ queue names shared by the API (producer) and worker (consumer). */
export const QUEUE_NAMES = {
  SYSTEM: 'system',
  VISIT_INVITE_EMAIL: 'visit-invite-email',
  VISIT_NO_SHOW: 'visit-no-show',
  VISIT_CANCEL_EMAIL: 'visit-cancel-email',
  SLOT_WARN: 'slot-warn',
  SLOT_EXPIRE: 'slot-expire',
  SLOT_SWEEPER: 'slot-sweeper',
  EOD_SWEEP: 'eod-sweep',
  FEEDBACK_REMINDER: 'feedback-reminder',
  DATA_RETENTION: 'data-retention',
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

/** Socket.IO event names (BRD §11, NTF-01). */
export const SOCKET_EVENTS = {
  VISIT_CREATED: 'visit.created',
  VISIT_UPDATED: 'visit.updated',
  VISIT_ARRIVED: 'visit.arrived',
  SLOT_WARNING: 'slot.warning',
  SLOT_EXPIRED: 'slot.expired',
  SLOT_EXTENDED: 'slot.extended',
  QUEUE_UPDATED: 'queue.updated',
  METRICS_TICK: 'metrics.tick',
} as const;

export type SocketEvent = (typeof SOCKET_EVENTS)[keyof typeof SOCKET_EVENTS];

/** Socket.IO room name builders (BRD §11, US-09-01). */
export const socketRoom = {
  locationSecurity: (locationId: string) => `loc:${locationId}:security`,
  locationTa: (locationId: string) => `loc:${locationId}:ta`,
  user: (userId: string) => `user:${userId}`,
  admin: () => 'admin',
} as const;

/** Redis pub/sub channel used by the worker to publish real-time events to the API gateway. */
export const REDIS_SOCKET_CHANNEL = 'ivms:socket-events';

/** In-app notification types (BRD §13, NTF-02). */
export const NOTIFICATION_TYPES = {
  SLOT_WARNING: 'slot.warning',
  SLOT_EXPIRED: 'slot.expired',
  SLOT_EXTENDED: 'slot.extended',
  VISIT_ARRIVED: 'visit.arrived',
  VISIT_DENIED: 'visit.denied',
} as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[keyof typeof NOTIFICATION_TYPES];
