/**
 * Supabase Edge Function: Send Email auth hook, through Resend.
 * An alternative to POST /api/auth/send-email-hook on the Kryptes server, without that server's cold start.
 * Use one of the two: Authentication, Hooks, Send Email.
 *
 * Secrets: SUPABASE_HOOK_SECRET (v1,whsec_...), RESEND_API_KEY, MAIL_FROM.
 */
import { Webhook } from "npm:standardwebhooks@1.0.0";
import { type HookPayload, messagesFor } from "./authEmails.ts";

const reply = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return reply(405, { error: "Use POST" });
  const secret = Deno.env.get("SUPABASE_HOOK_SECRET");
  const url = Deno.env.get("SUPABASE_URL");
  const resend = Deno.env.get("RESEND_API_KEY");
  if (!secret || !url || !resend) {
    console.error("SUPABASE_HOOK_SECRET, SUPABASE_URL and RESEND_API_KEY must be set");
    return reply(500, { error: "The email function is not set up" });
  }

  let payload: HookPayload;
  try {
    payload = new Webhook(secret.replace(/^v1,whsec_/, "")).verify(await req.text(), Object.fromEntries(req.headers)) as HookPayload;
  } catch {
    return reply(401, { error: "The signature does not match" });
  }

  // Never log the payload: it holds codes that can sign someone in
  try {
    const from = Deno.env.get("MAIL_FROM") || "Kryptes <onboarding@resend.dev>";
    for (const message of messagesFor(payload, url)) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${resend}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from, ...message }),
      });
      if (!res.ok) throw new Error(`Resend answered ${res.status}: ${await res.text()}`);
    }
  } catch (e) {
    console.error((e as Error).message);
    return reply(502, { error: "The email could not be sent" });
  }
  return reply(200);
});
