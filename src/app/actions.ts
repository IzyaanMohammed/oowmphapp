'use server';

import { readDb, writeDb } from '@/lib/db';
import { v4 as uuidv4 } from 'uuid';
import { revalidatePath } from 'next/cache';
import { Resend } from 'resend';

const BOOKING_NOTIFICATION_TO = 'bachu.m_oow@gemsedu.com';

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]!);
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
  if (index > -1) {
    db.sessions[index] = sessionToSave;
  } else {
    db.sessions.unshift({ ...sessionToSave, createdAt: session.createdAt ? new Date(session.createdAt).toISOString() : new Date().toISOString() });
  }
  
  await writeDb(db);
  revalidatePath('/dashboard');

  let notificationSent = false;
  let notificationError: string | undefined;
  if (isNewBooking) {
    try {
      if (!process.env.RESEND_API_KEY) throw new Error('Email service is not configured.');
      const resend = new Resend(process.env.RESEND_API_KEY);
      const date = new Date(sessionToSave.date);
      const details = sessionToSave.notes?.trim() || 'No additional details provided.';
      const html = `
        <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#18181b">
          <h1 style="font-size:22px">New booking: ${escapeHtml(sessionToSave.programName || 'Untitled booking')}</h1>
          <p><strong>Date:</strong> ${escapeHtml(date.toLocaleDateString('en-GB', { timeZone: 'Asia/Dubai', dateStyle: 'full' }))}</p>
          <p><strong>Time:</strong> ${escapeHtml(sessionToSave.startTime)} – ${escapeHtml(sessionToSave.endTime)}</p>
          <p><strong>Teacher:</strong> ${escapeHtml(sessionToSave.teacherName)}</p>
          <p><strong>Booked by:</strong> ${escapeHtml(sessionToSave.bookedByName || sessionToSave.teacherName)}</p>
          <p><strong>Details:</strong><br/>${escapeHtml(details).replace(/\n/g, '<br/>')}</p>
        </div>`;
      const fromEmail = process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev';
      const fromName = process.env.RESEND_FROM_NAME || 'MPH Booking Central';
      const { error } = await resend.emails.send({
        from: `${fromName} <${fromEmail}>`,
        to: [BOOKING_NOTIFICATION_TO],
        subject: 'New MPH booking notification',
        html,
      });
      if (error) throw new Error(error.message);
      notificationSent = true;
    } catch (error) {
      console.error('[Booking notification failed]', error);
      notificationError = 'Booking saved, but the notification email could not be sent.';
    }
  }

  return { session: sessionToSave, notificationSent, notificationError };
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
