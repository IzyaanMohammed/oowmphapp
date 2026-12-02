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
    return NextResponse.json({ ok: true, message: 'A test email was sent through Google Apps Script.' });
  } catch (error) {
    console.error('[Apps Script email test failed]', error);
    const message = error instanceof Error
      ? error.message
      : 'Email test failed. Check the Apps Script deployment and server settings.';
    return NextResponse.json({ ok: false, message }, { status: 502 });
  }
}
