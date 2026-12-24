import type { Request, Response } from "express";
import { Webhook } from "standardwebhooks";
import { type HookPayload, messagesFor } from "./authEmails";
import { sendMail } from "./mail";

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
  // Never log the payload: it holds codes that can sign someone in
  await sendMail(...messagesFor(payload, process.env.SUPABASE_URL ?? ""));
  if (payload.email_data.email_action_type === "signup" && process.env.ADMIN_EMAIL) {
    const text = `${payload.user.email} created an account.`;
    sendMail({ to: process.env.ADMIN_EMAIL, subject: "New Kryptes sign-up", text, html: "" }).catch((e: Error) => console.warn("[admin email]", e.message));
  }
  res.json({});
}
