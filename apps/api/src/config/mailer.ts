import nodemailer from 'nodemailer';
import type { Logger } from 'pino';

export type Mail = { to: string; subject: string; text: string };
export type Mailer = { send: (mail: Mail) => Promise<void> };

/** Temporary plain-text SMTP mailer (Mailpit locally) until queued, branded email exists. */
export function createMailer(smtpUrl: string, from: string, logger: Logger): Mailer {
  const transport = nodemailer.createTransport(smtpUrl);
  return {
    // Never rejects: a mail failure is logged, not shown to the person who asked for it.
    async send(mail) {
      try {
        await transport.sendMail({ from, ...mail });
      } catch (err) {
        logger.error({ err, subject: mail.subject }, 'mail not sent');
      }
    },
  };
}
