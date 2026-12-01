declare module 'nodemailer' {
  const nodemailer: {
    createTransport(options: Record<string, unknown>): {
      sendMail(message: Record<string, unknown>): Promise<{ messageId: string }>;
    };
  };

  export default nodemailer;
}
