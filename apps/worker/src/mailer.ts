import nodemailer from 'nodemailer';
import type { Logger } from 'pino';

export type Mail = { to: string; subject: string; text: string };
export type Mailer = { send: (mail: Mail) => Promise<void> };

/** Plain-text SMTP (Mailpit locally) until branded, queued email exists. */
export function createMailer(smtpUrl: string, from: string, logger: Logger): Mailer {
  const transport = nodemailer.createTransport(smtpUrl);
  return {
    // A mail failure is logged; it never undoes the state change it reports.
    async send(mail) {
      try {
        await transport.sendMail({ from, ...mail });
      } catch (err) {
        logger.error({ err, subject: mail.subject }, 'mail not sent');
      }
    },
  };
}
