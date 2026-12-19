import "server-only";
import { Resend } from "resend";
import { env } from "./env";

export type OutgoingEmail = { to: string; subject: string; text: string; html?: string };

/**
 * Sends transactional e-mail (verification, password reset, invitations) through Resend.
 * Without RESEND_API_KEY (local development) the message is printed to the server log instead,
 * so links can still be followed. The app never sends marketing or bulk e-mail.
 */
export async function sendEmail(message: OutgoingEmail): Promise<void> {
  const { RESEND_API_KEY, EMAIL_FROM } = env();
  if (!RESEND_API_KEY || !EMAIL_FROM) {
    console.info(`[e-posta: Resend yapılandırılmadı] Kime: ${message.to} | Konu: ${message.subject}\n${message.text}`);
    return;
  }
  const resend = new Resend(RESEND_API_KEY);
  const { error } = await resend.emails.send({
    from: EMAIL_FROM,
    to: message.to,
    subject: message.subject,
    text: message.text,
    html: message.html,
  });
  if (error) {
    // Do not log the recipient's full message or any secret; the error name is enough to debug.
    console.error(`[e-posta] Gönderilemedi: ${error.name}`);
    throw new Error("E-posta gönderilemedi");
  }
}
