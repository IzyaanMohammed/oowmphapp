'use server';

import { readDb, writeDb } from '@/lib/db';
import { v4 as uuidv4 } from 'uuid';
import { revalidatePath } from 'next/cache';
import { Resend } from 'resend';
import { DEFAULT_BOOKERS, getEmailForBookerName } from '@/lib/mock-data';

const BOOKING_NOTIFICATION_TO = ['izyaankaka11@gmail.com', 'bachu.m_oow@gemsedu.com'];

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]!);
}

function getBookerEmail(name: string, customBookers: any[]) {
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
  const db = await readDb();
  return db.sessions;
}

export async function saveSession(session: any) {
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
  const incomingPriority = db.bookerPriorities?.[getBookerEmail(sessionToSave.teacherName, db.bookers).toLowerCase()] ?? 5;
  const overlappingBookings = db.sessions.filter((existing: any) =>
    existing.id !== targetId
    && getBookingDateKey(existing.date) === getBookingDateKey(sessionToSave.date)
    && timesOverlap(existing, sessionToSave)
  );
  const blockingBookings = overlappingBookings.filter((existing: any) => {
    const existingPriority = db.bookerPriorities?.[getBookerEmail(existing.teacherName, db.bookers).toLowerCase()] ?? 5;
    return incomingPriority >= existingPriority;
  });

  if (blockingBookings.length > 0) {
    return {
      session: null,
      conflicts: blockingBookings.map((existing: any) => ({
        session: existing,
        email: getBookerEmail(existing.teacherName, db.bookers),
      })),
      notificationSent: false,
      notificationError: undefined,
      removedSessionIds: [],
    };
  }

  const removedSessionIds = overlappingBookings.map((booking: any) => booking.id);
  if (removedSessionIds.length > 0) {
    const overriddenIds = new Set(removedSessionIds);
    db.sessions = db.sessions.filter((existing: any) => !overriddenIds.has(existing.id));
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
    if (!process.env.RESEND_API_KEY) throw new Error('Email service is not configured.');
    const resend = new Resend(process.env.RESEND_API_KEY);
    const date = new Date(sessionToSave.date);
    const details = sessionToSave.notes?.trim() || 'No additional details provided.';
    const overriddenDetails = overlappingBookings.map((oldBooking: any) => {
      const oldDate = new Date(oldBooking.date).toLocaleDateString('en-GB', { timeZone: 'Asia/Dubai', dateStyle: 'full' });
      return `
      <li><strong>${escapeHtml(oldBooking.teacherName)}</strong>: ${escapeHtml(oldBooking.programName)} — ${escapeHtml(oldDate)}, ${escapeHtml(oldBooking.startTime)}–${escapeHtml(oldBooking.endTime)}.
      Booked by: ${escapeHtml(oldBooking.bookedByName || oldBooking.teacherName)}.<br/>Previous details: ${escapeHtml(oldBooking.notes?.trim() || 'None provided.')}</li>`;
    }).join('');
    const html = `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#18181b">
        <h1 style="font-size:22px">${isNewBooking ? 'New booking' : 'Booking updated'}: ${escapeHtml(sessionToSave.programName || 'Untitled booking')}</h1>
        <p><strong>Date:</strong> ${escapeHtml(date.toLocaleDateString('en-GB', { timeZone: 'Asia/Dubai', dateStyle: 'full' }))}</p>
        <p><strong>Time:</strong> ${escapeHtml(sessionToSave.startTime)} – ${escapeHtml(sessionToSave.endTime)}</p>
        <p><strong>Teacher:</strong> ${escapeHtml(sessionToSave.teacherName)}</p>
        <p><strong>Booked by:</strong> ${escapeHtml(sessionToSave.bookedByName || sessionToSave.teacherName)}</p>
        <p><strong>Details:</strong><br/>${escapeHtml(details).replace(/\n/g, '<br/>')}</p>
        ${overlappingBookings.length ? `<h2 style="font-size:17px">Replaced lower-priority booking(s)</h2><ul>${overriddenDetails}</ul>` : ''}
      </div>`;
    const fromEmail = process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev';
    const fromName = process.env.RESEND_FROM_NAME || 'MPH Booking Central';
    const displacedEmails = overlappingBookings.map((oldBooking: any) => getBookerEmail(oldBooking.teacherName, db.bookers));
    const bcc = [...new Set(displacedEmails.map((email: string) => email.trim().toLowerCase()))]
      .filter((email) => !BOOKING_NOTIFICATION_TO.includes(email));
    const { error } = await resend.emails.send({
      from: `${fromName} <${fromEmail}>`,
      to: BOOKING_NOTIFICATION_TO,
      ...(bcc.length ? { bcc } : {}),
      subject: isNewBooking ? 'New MPH booking notification' : 'MPH booking updated',
      html,
    });
    if (error) throw new Error(error.message);
    notificationSent = true;
  } catch (error) {
    console.error('[Booking notification failed]', error);
    notificationError = 'Booking saved, but the notification email could not be sent.';
  }

  return { session: sessionToSave, notificationSent, notificationError, removedSessionIds, conflicts: [] };
}

export async function deleteSession(id: string) {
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
  const db = await readDb();
  db.sessions = [];
  db.bulletins = [];
  db.notes = [];
  await writeDb(db);
  revalidatePath('/dashboard');
}

// ── Booker management (admin panel) ─────────────────────────────────────────

export async function getBookers() {
  const db = await readDb();
  return db.bookers ?? [];
}

export async function getBookerPriorities() {
  const db = await readDb();
  return db.bookerPriorities ?? {};
}

export async function saveBookerPriority(email: string, priority: number) {
  if (!Number.isInteger(priority) || priority < 1 || priority > 10) {
    throw new Error('Priority must be a whole number from 1 to 10.');
  }
  const db = await readDb();
  db.bookerPriorities ??= {};
  db.bookerPriorities[email.trim().toLowerCase()] = priority;
  await writeDb(db);
  revalidatePath('/admin');
}

export async function saveBooker(booker: { id?: string; name: string; email: string }) {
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
  const db = await readDb();
  if (!db.bookers) db.bookers = [];
  db.bookers = db.bookers.filter((b: any) => b.id !== id);
  await writeDb(db);
  revalidatePath('/admin');
  revalidatePath('/dashboard');
}
