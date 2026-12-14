import nodemailer, { type Transporter } from 'nodemailer';
import type { Env } from '../env';

export interface MailOptions {
  to: string;
  subject: string;
  html: string;
}

export function createMailer(env: Env): Transporter {
  return nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
  });
}

export async function sendMail(transporter: Transporter, from: string, opts: MailOptions): Promise<void> {
  await transporter.sendMail({ from, ...opts });
}
