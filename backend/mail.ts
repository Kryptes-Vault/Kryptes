import nodemailer from "nodemailer";
import type { Message } from "./authEmails";

const GMAIL = ["GMAIL_USER", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN"];
export const mailReady = () => !!(process.env.BREVO_API_KEY && process.env.MAIL_FROM) || !!process.env.SMTP_URL || GMAIL.every((n) => process.env[n]);

/** Brevo is reached over HTTPS, which works on hosts that block mail ports, such as Render's free plan. */
async function viaBrevo(m: Message) {
  const [, name, email] = /^\s*(?:"?([^"<]*?)"?\s*<)?([^<>\s]+@[^<>\s]+?)>?\s*$/.exec(process.env.MAIL_FROM!) ?? [];
  if (!email) throw new Error('MAIL_FROM must look like "Kryptes" <you@example.com>');
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": process.env.BREVO_API_KEY!, "Content-Type": "application/json" },
    body: JSON.stringify({ sender: { name: name || "Kryptes", email }, to: [{ email: m.to }], subject: m.subject, textContent: m.text, htmlContent: m.html || undefined }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Brevo answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

/** Brevo first, then SMTP_URL for any other mail service, then Gmail. */
export async function sendMail(...messages: Message[]) {
  if (process.env.BREVO_API_KEY && process.env.MAIL_FROM) return void (await Promise.all(messages.map(viaBrevo)));
  if (!mailReady()) throw new Error(`Set BREVO_API_KEY and MAIL_FROM, or SMTP_URL, or ${GMAIL.join(", ")}, to send email`);
  const { SMTP_URL, GMAIL_USER, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN, MAIL_FROM } = process.env;
  const transport = SMTP_URL
    ? nodemailer.createTransport(SMTP_URL)
    : nodemailer.createTransport({
        service: "gmail",
        auth: { type: "OAuth2", user: GMAIL_USER, clientId: GOOGLE_CLIENT_ID, clientSecret: GOOGLE_CLIENT_SECRET, refreshToken: GOOGLE_REFRESH_TOKEN },
      });
  const from = MAIL_FROM || `"Kryptes" <${GMAIL_USER || "no-reply@localhost"}>`;
  await Promise.all(messages.map((m) => transport.sendMail({ from, ...m })));
}

/** A plain notice. Callers pass only fixed text, dates and our own address, so nothing in it needs escaping. */
export const notice = (to: string, subject: string, lines: string[], link?: [text: string, url: string]): Message => ({
  to,
  subject,
  text: [...lines, ...(link ? [`${link[0]}: ${link[1]}`] : [])].join("\n\n"),
  html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:32px 24px;color:#22140d">
<p style="font-size:20px;font-weight:bold;color:#c84a04;margin:0 0 24px">Kryptes</p>
${lines.map((l) => `<p style="font-size:16px;line-height:1.5;margin:0 0 16px">${l}</p>`).join("\n")}
${link ? `<p style="margin:24px 0 0"><a href="${link[1]}" style="display:inline-block;background:#c84a04;color:#fff;padding:12px 20px;text-decoration:none;font-weight:bold">${link[0]}</a></p>` : ""}</div>`,
});
