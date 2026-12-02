type EmailMessage = {
  to: string | string[];
  subject: string;
  html: string;
  bookingNotification?: boolean;
};

export async function verifyEmailConnection() {
  const response = await sendEmail({
    to: process.env.EMAIL_TEST_RECIPIENT || 'bachu.m_oow@gemsedu.com',
    subject: 'MPH email delivery test',
    html: '<p>This is a test message from MPH Booking Central.</p>',
  });
  return response;
}

export async function sendEmail({ to, subject, html, bookingNotification = false }: EmailMessage) {
  const url = process.env.GOOGLE_APPS_SCRIPT_URL;
  const secret = process.env.GOOGLE_APPS_SCRIPT_SECRET;
  if (!url || !secret) {
    throw new Error('Email service is not configured. Set GOOGLE_APPS_SCRIPT_URL and GOOGLE_APPS_SCRIPT_SECRET.');
  }

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ secret, to, subject, html, bookingNotification }),
    cache: 'no-store',
    signal: AbortSignal.timeout(20_000),
  });

  const result = await response.json().catch(() => null) as { ok?: boolean; error?: string; id?: string } | null;
  if (!response.ok || !result?.ok) {
    throw new Error(result?.error || `Google Apps Script email request failed (${response.status}).`);
  }
  return { messageId: result.id || 'apps-script-sent' };
}
