'use server';

import { readDb, writeDb } from '@/lib/db';
import { v4 as uuidv4 } from 'uuid';
import { revalidatePath } from 'next/cache';
import { sendEmail } from '@/lib/email';
import { cookies } from 'next/headers';
import { DEFAULT_BOOKERS, getEmailForBookerName } from '@/lib/mock-data';

const BOOKING_NOTIFICATION_TO = [
  'bachu.m_oow@gemsedu.com',
  'zenu.m_oow@gemsedu.com',
  'nikhil.o_oow@gemsedu.com',
];
const ROLE_COOKIE = 'mph_authenticated_role';
const STAFF_CODE = 'MPH-2026';

async function setAuthenticatedRole(role: 'staff' | 'admin') {
  const cookieStore = await cookies();
  cookieStore.set(ROLE_COOKIE, role, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 7,
  });
}

export async function authenticateWithCode(code: string): Promise<'staff' | null> {
  if (code !== STAFF_CODE) return null;
  await setAuthenticatedRole('staff');
  return 'staff';
}

export async function authenticateAdminWithCode(code: string): Promise<boolean> {
  if (code !== 'adminmphapp123') return false;
  await setAuthenticatedRole('admin');
  return true;
}

export async function clearServerLogin() {
  const cookieStore = await cookies();
  cookieStore.delete(ROLE_COOKIE);
}

async function getAuthenticatedRole() {
  return (await cookies()).get(ROLE_COOKIE)?.value;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]!);
}

function getBookerContactEmail(name: string, customBookers: any[]) {
  const normalizedName = name.trim().toLowerCase();
  return [ ...DEFAULT_BOOKERS, ...customBookers ].find(
    (booker: any) => booker.name.trim().toLowerCase() === normalizedName
  )?.email ?? getEmailForBookerName(name);
}

function getBookingDateKey(value: string | Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dubai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date(value));
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function timesOverlap(first: any, second: any) {
  const toMinutes = (time: string) => {
    const [hours, minutes] = String(time).split(':').map(Number);
    return hours * 60 + minutes;
  };
  return toMinutes(first.startTime) < toMinutes(second.endTime)
    && toMinutes(first.endTime) > toMinutes(second.startTime);
}

export async function getSessions() {
  if (!['staff', 'admin'].includes((await getAuthenticatedRole()) ?? '')) return [];
  const db = await readDb();
  return db.sessions;
}

export async function saveSession(session: any) {
  const role = await getAuthenticatedRole();
  if (role !== 'staff' && role !== 'admin') {
    return {
      session: null,
      conflicts: [],
      notificationSent: false,
      error: 'Please log in again to book a session.',
    };
  }

  const db = await readDb();
  const isTempId = !session.id || String(session.id).startsWith('local-');
  const targetId = isTempId ? uuidv4() : session.id;

  const index = db.sessions.findIndex((s: any) => s.id === session.id || (isTempId && s.id === targetId));
  const sessionToSave = {
    ...session,
    id: targetId,
    updatedAt: new Date().toISOString(),
  };

  const isNewBooking = index === -1;
  if (role === 'admin' && isNewBooking) {
    return { session: null, conflicts: [], notificationSent: false, error: 'Admins can edit or remove bookings, but only staff can create new bookings.' };
  }
  if (role === 'staff' && !isNewBooking) {
    return { session: null, conflicts: [], notificationSent: false, error: 'Only admins can edit existing bookings.' };
  }

  const overlappingBookings = db.sessions.filter((existing: any) =>
    existing.id !== targetId
    && getBookingDateKey(existing.date) === getBookingDateKey(sessionToSave.date)
    && timesOverlap(existing, sessionToSave)
  );
  if (overlappingBookings.length > 0) {
    return {
      session: null,
      conflicts: overlappingBookings.map((existing: any) => ({
        session: existing,
        email: getBookerContactEmail(existing.teacherName, db.bookers),
      })),
      notificationSent: false,
      notificationError: undefined,
    };
  }

  const savedIndex = db.sessions.findIndex((existing: any) => existing.id === targetId);
  if (savedIndex > -1) {
    db.sessions[savedIndex] = sessionToSave;
  } else {
    db.sessions.unshift({ ...sessionToSave, createdAt: session.createdAt ? new Date(session.createdAt).toISOString() : new Date().toISOString() });
  }

  await writeDb(db);
  revalidatePath('/dashboard');

  let notificationSent = false;
  let notificationError: string | undefined;
  try {
    const date = new Date(sessionToSave.date);
    const details = sessionToSave.notes?.trim() || 'No additional details provided.';
    const html = `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#18181b">
        <h1 style="font-size:22px">${isNewBooking ? 'New booking' : 'Booking updated'}: ${escapeHtml(sessionToSave.programName || 'Untitled booking')}</h1>
        <p><strong>Date:</strong> ${escapeHtml(date.toLocaleDateString('en-GB', { timeZone: 'Asia/Dubai', dateStyle: 'full' }))}</p>
        <p><strong>Time:</strong> ${escapeHtml(sessionToSave.startTime)} – ${escapeHtml(sessionToSave.endTime)}</p>
        <p><strong>Teacher:</strong> ${escapeHtml(sessionToSave.teacherName)}</p>
        <p><strong>Booked by:</strong> ${escapeHtml(sessionToSave.bookedByName || sessionToSave.teacherName)}</p>
        <p><strong>Details:</strong><br/>${escapeHtml(details).replace(/\n/g, '<br/>')}</p>
      </div>`;
    await sendEmail({
      to: BOOKING_NOTIFICATION_TO,
      subject: isNewBooking ? 'New MPH booking notification' : 'MPH booking updated',
      html,
    });
    notificationSent = true;
  } catch (error) {
    const smtpError = error as NodeJS.ErrnoException & { responseCode?: number };
    const smtpCode = smtpError?.code;
    const responseCode = smtpError?.responseCode;
    const errorMessage = error instanceof Error ? error.message : '';
    console.error('[Booking notification failed]', {
      code: smtpCode || 'none',
      responseCode: responseCode || 'none',
      name: error instanceof Error ? error.name : 'UnknownError',
    });
    if (errorMessage.includes('Email service is not configured')) {
      notificationError = 'Booking saved, but the server has no SMTP credentials. Add SMTP_USER and SMTP_PASSWORD to the server environment and restart the app.';
    } else if (smtpCode === 'EAUTH' || responseCode === 535 || responseCode === 534) {
      notificationError = 'Booking saved, but Gmail rejected the SMTP login. Check that SMTP_PASSWORD is a current Gmail App Password and that SMTP_USER is the same Gmail account.';
    } else if (smtpCode === 'EDNS' || smtpCode === 'ENOTFOUND' || smtpCode === 'EAI_AGAIN') {
      notificationError = 'Booking saved, but the app could not find the SMTP server. Check SMTP_HOST is smtp.gmail.com.';
    } else if (smtpCode === 'ETIMEDOUT' || smtpCode === 'ECONNECTION' || smtpCode === 'ESOCKET') {
      notificationError = 'Booking saved, but the app could not connect to Gmail SMTP. Check the SMTP port and SSL/TLS settings.';
    } else {
      const diagnostic = smtpCode || (responseCode ? `SMTP ${responseCode}` : error instanceof Error ? error.name : 'unknown error');
      notificationError = `Booking saved, but email delivery failed (${diagnostic}). Check the server SMTP settings and logs.`;
    }
  }

  return { session: sessionToSave, notificationSent, notificationError, conflicts: [] };
}

export async function deleteSession(id: string) {
  if (await getAuthenticatedRole() !== 'admin') {
    throw new Error('Only administrators can delete bookings.');
  }
  const db = await readDb();
  db.sessions = db.sessions.filter((s: any) => s.id !== id);
  await writeDb(db);
  revalidatePath('/dashboard');
}

export async function getBulletins() {
  const db = await readDb();
  return db.bulletins;
}

export async function saveBulletin(bulletin: any) {
  const db = await readDb();
  const isTempId = !bulletin.id || String(bulletin.id).startsWith('local-');
  const targetId = isTempId ? uuidv4() : bulletin.id;

  const index = db.bulletins.findIndex((b: any) => b.id === bulletin.id || (isTempId && b.id === targetId));
  
  const bulletinToSave = {
    ...bulletin,
    id: targetId,
    updatedAt: new Date().toISOString(),
  };

  if (index > -1) {
    db.bulletins[index] = bulletinToSave;
  } else {
    db.bulletins.unshift({ ...bulletinToSave, createdAt: bulletin.createdAt ? new Date(bulletin.createdAt).toISOString() : new Date().toISOString() });
  }
  
  await writeDb(db);
  revalidatePath('/dashboard');
  return bulletinToSave;
}

export async function deleteBulletin(id: string) {
  const db = await readDb();
  db.bulletins = db.bulletins.filter((b: any) => b.id !== id);
  await writeDb(db);
  revalidatePath('/dashboard');
}

export async function getNotes() {
  const db = await readDb();
  return db.notes;
}

export async function saveNote(note: any) {
  const db = await readDb();
  const isTempId = !note.id || String(note.id).startsWith('local-');
  const targetId = isTempId ? uuidv4() : note.id;

  const index = db.notes.findIndex((n: any) => n.id === note.id || (isTempId && n.id === targetId));
  
  const noteToSave = {
    ...note,
    id: targetId,
    updatedAt: new Date().toISOString(),
  };

  if (index > -1) {
    db.notes[index] = noteToSave;
  } else {
    db.notes.unshift({ ...noteToSave, createdAt: note.createdAt ? new Date(note.createdAt).toISOString() : new Date().toISOString() });
  }
  
  await writeDb(db);
  revalidatePath('/dashboard');
  return noteToSave;
}

export async function deleteNote(id: string) {
  const db = await readDb();
  db.notes = db.notes.filter((n: any) => n.id !== id);
  await writeDb(db);
  revalidatePath('/dashboard');
}

export async function clearDatabase() {
  if (await getAuthenticatedRole() !== 'admin') {
    throw new Error('Only administrators can clear the booking database.');
  }
  const db = await readDb();
  db.sessions = [];
  db.bulletins = [];
  db.notes = [];
  await writeDb(db);
  revalidatePath('/dashboard');
}

// ── Booker management (admin panel) ─────────────────────────────────────────

export async function getBookers() {
  if (!['staff', 'admin'].includes((await getAuthenticatedRole()) ?? '')) return [];
  const db = await readDb();
  return db.bookers ?? [];
}

export async function saveBooker(booker: { id?: string; name: string; email: string }) {
  if (await getAuthenticatedRole() !== 'admin') {
    throw new Error('Only administrators can manage bookers.');
  }
  const db = await readDb();
  if (!db.bookers) db.bookers = [];

  const isTempId = !booker.id || String(booker.id).startsWith('local-');
  const targetId = isTempId ? uuidv4() : booker.id!;

  const index = db.bookers.findIndex((b: any) => b.id === booker.id || (isTempId && b.id === targetId));

  const bookerToSave = { ...booker, id: targetId };

  if (index > -1) {
    db.bookers[index] = bookerToSave;
  } else {
    db.bookers.push(bookerToSave);
  }

  await writeDb(db);
  revalidatePath('/admin');
  revalidatePath('/dashboard');
  return bookerToSave;
}

export async function deleteBooker(id: string) {
  if (await getAuthenticatedRole() !== 'admin') {
    throw new Error('Only administrators can manage bookers.');
  }
  const db = await readDb();
  if (!db.bookers) db.bookers = [];
  db.bookers = db.bookers.filter((b: any) => b.id !== id);
  await writeDb(db);
  revalidatePath('/admin');
  revalidatePath('/dashboard');
}
