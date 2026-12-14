import type { Processor } from 'bullmq';
import type { Transporter } from 'nodemailer';
import type { Logger } from 'pino';
import QRCode from 'qrcode';
import { sendMail } from '../mailer/mailer';

export interface InviteEmailJobData {
  visitId: string;
  inviteToken: string;
  candidateEmail: string;
  candidateName: string;
  visitDate: string;
  position?: string;
  slots: { round: number; room: string; start: string; end: string }[];
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  });
}

function formatDate(dateStr: string): string {
  return new Date(dateStr + 'T00:00:00+05:30').toLocaleDateString('en-IN', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
}

export function createVisitInviteEmailProcessor(
  logger: Logger,
  mailer: Transporter,
  mailFrom: string,
): Processor<InviteEmailJobData> {
  return async (job) => {
    const { visitId, inviteToken, candidateEmail, candidateName, visitDate, position, slots } =
      job.data;
    logger.info({ visitId, candidateEmail }, 'visit-invite-email: generating QR and sending');

    const qrDataUrl = await QRCode.toDataURL(inviteToken, { width: 200, margin: 2 });

    const slotRows = slots
      .map(
        (s) =>
          `<tr>
            <td style="padding:6px 12px;border-bottom:1px solid #eee;">Round ${s.round}</td>
            <td style="padding:6px 12px;border-bottom:1px solid #eee;">${s.room}</td>
            <td style="padding:6px 12px;border-bottom:1px solid #eee;">${formatTime(s.start)} – ${formatTime(s.end)}</td>
          </tr>`,
      )
      .join('');

    const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="font-family:sans-serif;color:#222;max-width:600px;margin:0 auto;padding:24px;">
  <h2 style="color:#1a56db;">Interview Invitation</h2>
  <p>Dear ${candidateName},</p>
  <p>You have been scheduled for an interview at our office.</p>
  <table style="border-collapse:collapse;width:100%;margin:16px 0;">
    <tr style="background:#f5f5f5;">
      <th style="padding:8px 12px;text-align:left;">Date</th>
      <td style="padding:8px 12px;" colspan="2">${formatDate(visitDate)}</td>
    </tr>
    ${position ? `<tr><th style="padding:8px 12px;text-align:left;">Position</th><td style="padding:8px 12px;" colspan="2">${position}</td></tr>` : ''}
    <tr style="background:#f5f5f5;">
      <th style="padding:8px 12px;text-align:left;">Round</th>
      <th style="padding:8px 12px;text-align:left;">Room</th>
      <th style="padding:8px 12px;text-align:left;">Time</th>
    </tr>
    ${slotRows}
  </table>
  <p><strong>Please present this QR code at the security gate for check-in:</strong></p>
  <img src="${qrDataUrl}" alt="Check-in QR code" style="display:block;margin:16px 0;" />
  <p style="font-size:0.85em;color:#555;">
    By attending this interview you consent to our
    <a href="https://ivms.coditas.com/privacy">privacy notice</a>.
    Your photo and ID details are collected at entry for security purposes and kept for 3 years.
  </p>
  <p>We look forward to meeting you. Please arrive at least 10 minutes early.<br>— The Talent Acquisition Team</p>
</body>
</html>`;

    await sendMail(mailer, mailFrom, {
      to: candidateEmail,
      subject: `Interview scheduled for ${formatDate(visitDate)}${position ? ` — ${position}` : ''}`,
      html,
    });

    logger.info({ visitId, candidateEmail }, 'visit-invite-email: sent');
  };
}
