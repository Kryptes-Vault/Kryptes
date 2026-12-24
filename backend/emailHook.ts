import type { Request, Response } from "express";
import nodemailer from "nodemailer";
import { Webhook } from "standardwebhooks";
import { type HookPayload, messagesFor } from "./authEmails";

function mailer() {
  const { GMAIL_USER, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN } = process.env;
  if (!GMAIL_USER || !GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REFRESH_TOKEN)
    throw new Error("GMAIL_USER, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and GOOGLE_REFRESH_TOKEN must be set to send email");
  return nodemailer.createTransport({
    service: "gmail",
    auth: { type: "OAuth2", user: GMAIL_USER, clientId: GOOGLE_CLIENT_ID, clientSecret: GOOGLE_CLIENT_SECRET, refreshToken: GOOGLE_REFRESH_TOKEN },
  });
}

/** Supabase calls this for every auth email. An error here makes the person see that the email was not sent. */
export async function sendEmailHook(req: Request, res: Response) {
  const secret = process.env.SUPABASE_HOOK_SECRET;
  if (!secret) throw new Error("SUPABASE_HOOK_SECRET is not set");
  let payload: HookPayload;
  try {
    payload = new Webhook(secret.replace(/^v1,whsec_/, "")).verify(req.body as Buffer, req.headers as Record<string, string>) as HookPayload;
  } catch {
    return void res.status(401).json({ error: "The signature does not match." });
  }
  const transport = mailer();
  const from = process.env.MAIL_FROM || `"Kryptes" <${process.env.GMAIL_USER}>`;
  // Never log the payload: it holds codes that can sign someone in
  await Promise.all(messagesFor(payload, process.env.SUPABASE_URL ?? "").map((m) => transport.sendMail({ from, ...m })));
  if (payload.email_data.email_action_type === "signup" && process.env.ADMIN_EMAIL)
    transport
      .sendMail({ from, to: process.env.ADMIN_EMAIL, subject: "New Kryptes sign-up", text: `${payload.user.email} created an account.` })
      .catch((e: Error) => console.warn("[admin email]", e.message));
  res.json({});
}
