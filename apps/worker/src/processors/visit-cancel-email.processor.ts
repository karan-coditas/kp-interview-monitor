import type { Processor } from 'bullmq';
import type { Transporter } from 'nodemailer';
import type { Logger } from 'pino';
import { sendMail } from '../mailer/mailer';

export interface CancelEmailJobData {
  visitId: string;
  candidateEmail: string;
  candidateName: string;
  visitDate: string;
  cancelReason?: string;
}

export function createVisitCancelEmailProcessor(
  logger: Logger,
  mailer: Transporter,
  mailFrom: string,
): Processor<CancelEmailJobData> {
  return async (job) => {
    const { candidateEmail, candidateName, visitDate, cancelReason } = job.data;
    logger.info({ visitId: job.data.visitId }, 'visit-cancel-email: sending');
    await sendMail(mailer, mailFrom, {
      to: candidateEmail,
      subject: 'Your interview visit has been cancelled',
      html: `<p>Dear ${candidateName},</p><p>Your interview visit scheduled for ${visitDate} has been cancelled.${cancelReason ? ` Reason: ${cancelReason}` : ''}</p><p>Please contact your recruiter for more information.</p>`,
    });
  };
}
