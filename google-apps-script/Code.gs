/**
 * MPH Booking Central email relay.
 *
 * In Apps Script, set Script Property EMAIL_RELAY_SECRET to the same random
 * value stored as GOOGLE_APPS_SCRIPT_SECRET in the app host's environment.
 */
const BOOKING_NOTIFICATION_RECIPIENTS = [
  'bachu.m_oow@gemsedu.com',
  'zenu.m_oow@gemsedu.com',
  'nikhil.o_oow@gemsedu.com'
];

function doPost(e) {
  try {
    const payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const expectedSecret = PropertiesService.getScriptProperties().getProperty('EMAIL_RELAY_SECRET');
    if (!expectedSecret || !payload.secret || !constantTimeEquals_(String(payload.secret), expectedSecret)) {
      return json_({ ok: false, error: 'Unauthorized.' });
    }

    const recipients = payload.bookingNotification
      ? BOOKING_NOTIFICATION_RECIPIENTS
      : (Array.isArray(payload.to) ? payload.to : [payload.to]);
    const cleanRecipients = recipients
      .map(function (value) { return String(value || '').trim(); })
      .filter(Boolean);
    if (!cleanRecipients.length || cleanRecipients.length > 20 || cleanRecipients.some(function (email) {
      return !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(email);
    })) {
      return json_({ ok: false, error: 'Invalid recipient list.' });
    }

    const subject = String(payload.subject || '').trim();
    const html = String(payload.html || '');
    if (!subject || subject.length > 200 || !html || html.length > 100000) {
      return json_({ ok: false, error: 'Invalid email subject or body.' });
    }

    MailApp.sendEmail({
      to: cleanRecipients.join(','),
      subject: subject,
      body: 'This message contains HTML content. Please view it in an HTML-capable email app.',
      htmlBody: html,
      name: 'MPH Booking Central'
    });
    return json_({ ok: true, id: Utilities.getUuid() });
  } catch (error) {
    console.error(error);
    return json_({ ok: false, error: 'Email relay failed.' });
  }
}

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}

function constantTimeEquals_(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
