import type { Processor } from 'bullmq';
import type { Transporter } from 'nodemailer';
import type { Logger } from 'pino';
import { sendMail } from '../mailer/mailer';

export interface FeedbackReminderJobData {
  slotId: string;
  interviewerEmail: string;
  interviewerName: string;
  candidateName: string;
  reminderNumber: 1 | 2;
}

export function createFeedbackReminderProcessor(
  logger: Logger,
  mailer: Transporter,
  mailFrom: string,
): Processor<FeedbackReminderJobData> {
  return async (job) => {
    const { interviewerEmail, interviewerName, candidateName, reminderNumber } = job.data;
    logger.info({ slotId: job.data.slotId, reminderNumber }, 'feedback-reminder: sending');
    await sendMail(mailer, mailFrom, {
      to: interviewerEmail,
      subject: `Reminder: Please submit feedback for ${candidateName}`,
      html: `<p>Dear ${interviewerName},</p><p>This is reminder #${reminderNumber}. Please submit your interview feedback for <strong>${candidateName}</strong>.</p>`,
    });
  };
}
