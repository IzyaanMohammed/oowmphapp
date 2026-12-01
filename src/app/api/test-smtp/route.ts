import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { verifyEmailConnection } from '@/lib/email';

export async function POST() {
  const role = (await cookies()).get('mph_authenticated_role')?.value;
  if (role !== 'admin') {
    return NextResponse.json({ ok: false, message: 'Admin access is required.' }, { status: 401 });
  }

  try {
    await verifyEmailConnection();
    return NextResponse.json({
      ok: true,
      message: 'Gmail accepted the SMTP login. No email was sent.',
    });
  } catch (error) {
    const smtpError = error as NodeJS.ErrnoException & { responseCode?: number };
    const code = smtpError.code;
    const responseCode = smtpError.responseCode;

    console.error('[SMTP connection check failed]', {
      code: code || 'none',
      responseCode: responseCode || 'none',
    });

    let message = 'Connection check failed. Check the Vercel environment settings and server logs.';
    if (error instanceof Error && error.message.includes('Email service is not configured')) {
      message = 'Vercel is missing SMTP_USER or SMTP_PASSWORD for this deployment.';
    } else if (responseCode === 535) {
      message = 'Gmail returned SMTP 535: it did not accept the username and app password.';
    } else if (responseCode === 534) {
      message = 'Gmail returned SMTP 534: this account requires an app-specific password.';
    } else if (code === 'EAUTH') {
      message = 'Gmail rejected SMTP authentication. Check the account and current app password.';
    } else if (code === 'EDNS' || code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
      message = 'The server could not find the SMTP host. It should be smtp.gmail.com.';
    } else if (code === 'ETIMEDOUT' || code === 'ECONNECTION' || code === 'ESOCKET') {
      message = 'The server could not connect to Gmail SMTP. Check the port and SSL/TLS settings.';
    }

    return NextResponse.json({ ok: false, code, responseCode, message }, { status: 502 });
  }
}
