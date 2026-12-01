import nodemailer from 'nodemailer';

export async function sendEmail({
  to,
  subject,
  html,
}: {
  to: string | string[];
  subject: string;
  html: string;
}) {
  const user = process.env.SMTP_USER;
  const password = process.env.SMTP_PASSWORD;
  if (!user || !password) {
    throw new Error('Email service is not configured. Set SMTP_USER and SMTP_PASSWORD.');
  }

  const port = Number(process.env.SMTP_PORT || 465);
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port,
    secure: port === 465,
    // Gmail shows app passwords with spaces for readability; SMTP needs the 16 characters.
    auth: { user, pass: password.replace(/\s+/g, '') },
  });

  return transporter.sendMail({
    from: process.env.SMTP_FROM || user,
    to,
    subject,
    html,
  });
}
