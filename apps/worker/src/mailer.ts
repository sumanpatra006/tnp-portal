import nodemailer from 'nodemailer';

export type Outgoing = {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
};

/** What the provider returned for an accepted email. */
export type Sent = { messageId: string; response: string };
export type Sender = { send: (mail: Outgoing) => Promise<Sent> };

/** SMTP: Mailpit locally, Resend's SMTP relay in production, chosen by SMTP_URL. */
export function createSender(smtpUrl: string, from: string): Sender {
  const transport = nodemailer.createTransport(smtpUrl);
  return {
    async send(mail) {
      const info = await transport.sendMail({ from, ...mail });
      return { messageId: info.messageId, response: info.response };
    },
  };
}
