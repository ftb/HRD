import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import nodemailer from "nodemailer";

/**
 * Outgoing email: one transport (sendMail) that delivers by SMTP, or writes to an outbox folder or the console outside
 * production, and the texts of the password-recovery message in the five languages.
 */

/** A plain-text message; the sender comes from MAIL_FROM. */
export interface Mail {
  to: string;
  subject: string;
  text: string;
}

/**
 * Sends one email. Where it goes depends on the environment:
 *  - SMTP_URL set (for example smtps://user:password@smtp.example.com:465): real delivery, From = MAIL_FROM.
 *  - Otherwise, outside production only: MAIL_OUTBOX_DIR writes each message as a JSON file (used by the
 *    tests), and with no directory the message is printed on the server console.
 *  - Otherwise, in production, it throws: no mail service is configured.
 */
export async function sendMail(mail: Mail): Promise<void> {
  const smtpUrl = process.env.SMTP_URL;
  const from = process.env.MAIL_FROM || "TalentForge <no-reply@localhost>";

  if (smtpUrl) {
    await nodemailer.createTransport(smtpUrl).sendMail({ from, to: mail.to, subject: mail.subject, text: mail.text });
    return;
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("SMTP_URL is not set: cannot send email");
  }

  const dir = process.env.MAIL_OUTBOX_DIR;
  if (dir) {
    await mkdir(dir, { recursive: true });
    const file = path.join(dir, `${Date.now()}-${randomUUID()}.json`);
    await writeFile(file, JSON.stringify({ from, ...mail }, null, 2));
    return;
  }

  console.log(`[mail] To: ${mail.to}\n[mail] Subject: ${mail.subject}\n${mail.text}`);
}

/** The public address of the app, for links in emails. Never taken from the request: a forged Host header would poison the link. */
export function appBaseUrl(): string {
  const configured = process.env.APP_BASE_URL?.trim().replace(/\/+$/, "");
  if (configured) return configured;
  if (process.env.NODE_ENV === "production") throw new Error("APP_BASE_URL is not set: cannot build links for emails");
  return "http://localhost:3000";
}

// Subject and body of the password-recovery email by language code; a language without a text uses English.
const TEXTS: Record<string, { subject: string; body: (name: string, link: string) => string }> = {
  it: {
    subject: "Reimposta la tua password",
    body: (name, link) =>
      `Ciao ${name},\n\nè stata chiesta la reimpostazione della password del tuo account. Per sceglierne una nuova apri il link (valido 1 ora, utilizzabile una sola volta):\n\n${link}\n\nSe non l'hai chiesto tu, ignora questo messaggio: la tua password resta quella di prima.`,
  },
  en: {
    subject: "Reset your password",
    body: (name, link) =>
      `Hello ${name},\n\nA password reset was requested for your account. To choose a new password open the link below (valid for 1 hour, single use):\n\n${link}\n\nIf you did not ask for this, ignore this message: your password stays the same.`,
  },
  es: {
    subject: "Restablece tu contraseña",
    body: (name, link) =>
      `Hola ${name},\n\nSe ha solicitado restablecer la contraseña de tu cuenta. Para elegir una nueva abre el enlace (válido 1 hora, de un solo uso):\n\n${link}\n\nSi no lo has pedido tú, ignora este mensaje: tu contraseña no cambia.`,
  },
  fr: {
    subject: "Réinitialisez votre mot de passe",
    body: (name, link) =>
      `Bonjour ${name},\n\nUne réinitialisation du mot de passe de votre compte a été demandée. Pour en choisir un nouveau, ouvrez le lien (valable 1 heure, à usage unique) :\n\n${link}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez ce message : votre mot de passe ne change pas.`,
  },
  de: {
    subject: "Passwort zurücksetzen",
    body: (name, link) =>
      `Hallo ${name},\n\nfür Ihr Konto wurde das Zurücksetzen des Passworts angefordert. Öffnen Sie den Link, um ein neues Passwort zu wählen (1 Stunde gültig, nur einmal verwendbar):\n\n${link}\n\nWenn Sie das nicht angefordert haben, ignorieren Sie diese Nachricht: Ihr Passwort bleibt unverändert.`,
  },
};

/** The recovery email for `to`: the text in `language` (English when unknown) with the link to /reset-password carrying the token. */
export function passwordResetMail(to: string, name: string, language: string, token: string): Mail {
  const text = TEXTS[language] ?? TEXTS.en;
  const link = `${appBaseUrl()}/reset-password?token=${encodeURIComponent(token)}`;
  return { to, subject: text.subject, text: text.body(name, link) };
}
