import nodemailer from 'nodemailer';
import { env } from '../config/env';

export function isGmailSmtpConfigured(): boolean {
  return Boolean(env.smtpUser && env.smtpPass);
}

export function buildGmailComposeUrl(to: string, subject: string, body: string): string {
  const params = new URLSearchParams({
    view: 'cm',
    fs: '1',
    to,
    su: subject,
    body,
  });
  return `https://mail.google.com/mail/?${params.toString()}`;
}

export async function sendEmailViaGmail(input: {
  fromDisplay?: string;
  to: string;
  subject: string;
  body: string;
}): Promise<{ status: 'SENT' | 'QUEUED' | 'FAILED'; provider: 'GMAIL_SMTP' | 'GMAIL_COMPOSE'; composeUrl: string; error?: string }> {
  const composeUrl = buildGmailComposeUrl(input.to, input.subject, input.body);

  if (!isGmailSmtpConfigured()) {
    return {
      status: 'QUEUED',
      provider: 'GMAIL_COMPOSE',
      composeUrl,
    };
  }

  try {
    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: env.smtpUser,
        pass: env.smtpPass,
      },
    });

    await transporter.sendMail({
      from: input.fromDisplay ? `"${input.fromDisplay}" <${env.smtpUser}>` : env.smtpUser,
      to: input.to,
      subject: input.subject,
      text: input.body,
    });

    return {
      status: 'SENT',
      provider: 'GMAIL_SMTP',
      composeUrl,
    };
  } catch (err) {
    return {
      status: 'FAILED',
      provider: 'GMAIL_SMTP',
      composeUrl,
      error: err instanceof Error ? err.message : 'SMTP delivery failed.',
    };
  }
}
