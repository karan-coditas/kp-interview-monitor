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
