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

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n"]/g, '').trim();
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

    const safeDisplay = input.fromDisplay ? sanitizeHeaderValue(input.fromDisplay) : '';
    await transporter.sendMail({
      from: safeDisplay ? `"${safeDisplay}" <${env.smtpUser}>` : env.smtpUser,
      to: sanitizeHeaderValue(input.to),
      subject: input.subject.replace(/[\r\n]/g, ' '),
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
