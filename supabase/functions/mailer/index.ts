/**
 * Every Kryptes email leaves from here. Gmail first, Resend when Gmail fails.
 *
 * Two kinds of call:
 *   - Supabase Auth (Authentication, Hooks, Send Email), signed with SEND_EMAIL_HOOK_SECRET.
 *   - { job: "<id>" } for a row in mail_jobs. Only the database and the Kryptes server can make such a row, and each is
 *     sent once, so knowing this address lets nobody send anything. That is why the function needs no key of its own.
 *
 * Secrets: GMAIL_USER, GMAIL_APP_PASSWORD, SEND_EMAIL_HOOK_SECRET, and RESEND_API_KEY for the backup.
 */
import { createClient } from "npm:@supabase/supabase-js@2.49.1";
import nodemailer from "npm:nodemailer@11.1.0";
import { Webhook } from "npm:standardwebhooks@1.0.0";
import { type HookPayload, mailBroken, type Message, messagesFor, newAccount } from "./authEmails.ts";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;
type Job = { id: string; kind: "new_account" | "check" | "message"; user_id: string | null; message: Message | null };

const env = (name: string) => Deno.env.get(name)?.trim() || "";
const reply = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const text = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/\s+/g, " ").slice(0, 160);
const now = () => `${new Date().toLocaleString("en-IN", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Kolkata" })} (India time)`;
const background = (p: Promise<unknown>) => {
  const safe = p.catch((e) => console.error("[mail]", text(e)));
  if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(safe);
};
const db = () =>
  createClient(env("SUPABASE_URL"), env("SUPABASE_SECRET_KEYS") ? JSON.parse(env("SUPABASE_SECRET_KEYS")).default : env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

const gmail = () => {
  const user = env("GMAIL_USER");
  const pass = env("GMAIL_APP_PASSWORD").replace(/\s/g, "");
  if (!user || !pass) throw new Error("GMAIL_USER and GMAIL_APP_PASSWORD are not set");
  // Supabase blocks ports 25 and 587, so 465
  return nodemailer.createTransport({ host: env("SMTP_HOST") || "smtp.gmail.com", port: Number(env("SMTP_PORT") || 465), secure: true, auth: { user, pass }, connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 12000 });
};

/** Without a domain of its own (RESEND_FROM), a Resend account can email only its owner. That is enough for the warnings. */
async function viaResend(m: Message) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: env("RESEND_FROM") || "Kryptes <onboarding@resend.dev>", to: [m.to], subject: m.subject, text: m.text, html: m.html }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Resend answered ${res.status}: ${(await res.text()).slice(0, 120)}`);
}

/** Tells the owner once a day at most, and through Resend, because Gmail is what broke. */
async function warnOwner(cause: unknown) {
  console.error("[gmail]", text(cause));
  if (!env("RESEND_API_KEY")) return;
  const { data: to, error } = await db().rpc("claim_mail_alert");
  if (error) throw new Error(error.message);
  if (to) await viaResend(mailBroken(to, { reason: text(cause), when: now(), refused: (cause as { code?: string }).code === "EAUTH" }));
}

async function send(m: Message) {
  try {
    await gmail().sendMail({ from: `"Kryptes" <${env("GMAIL_USER")}>`, ...m });
  } catch (e) {
    background(warnOwner(e));
    // A refused address is not Gmail's fault, and Resend would refuse it too
    if (!env("RESEND_API_KEY") || (e as { code?: string }).code === "EENVELOPE") throw e;
    await viaResend(m);
  }
}

async function authEmail(req: Request, secret: string) {
  let payload: HookPayload;
  try {
    payload = new Webhook(secret.replace(/^v1,whsec_/, "")).verify(await req.text(), Object.fromEntries(req.headers)) as HookPayload;
  } catch {
    return reply(401, { error: "The signature does not match" });
  }
  // Never log the payload: it holds codes that can sign someone in
  const sending = Promise.all(messagesFor(payload, env("SUPABASE_URL")).map(send));
  // Supabase gives up after 5 seconds. A slow send goes on in the background instead of being reported as failed.
  const late = new Promise((done) => setTimeout(done, 4000, "late"));
  try {
    if ((await Promise.race([sending, late])) === "late") background(sending);
  } catch (e) {
    console.error("[auth email]", text(e));
    return reply(502, { error: "The email could not be sent. Try again in a few minutes." });
  }
  return reply(200);
}

const HOW: Record<string, string> = { email: "Email and password", google: "Google", azure: "Microsoft", twitter: "X", x: "X", linkedin_oidc: "LinkedIn" };

async function runJob(id: string) {
  const client = db();
  const { data, error } = await client.rpc("claim_mail_job", { job: id });
  if (error) throw new Error(error.message);
  const job = (data as Job[])[0];
  if (!job) return reply(404, { error: "No such email, or it was already sent" });
  try {
    if (job.kind === "message") await send(job.message!);
    if (job.kind === "check") {
      const works = async () => void (await gmail().verify());
      await works().catch(works).catch(warnOwner);
    }
    if (job.kind === "new_account") {
      const [{ data: owner }, { data: found, error: missing }, { count }] = await Promise.all([
        client.rpc("mail_owner"),
        client.auth.admin.getUserById(job.user_id!),
        client.from("mail_jobs").select("id", { count: "exact", head: true }).eq("kind", "new_account"),
      ]);
      if (missing) throw new Error(missing.message);
      const how = String(found.user.app_metadata?.provider ?? "email");
      if (owner) await send(newAccount(owner, { email: found.user.email || "No email address", how: HOW[how] ?? how, when: now(), total: count ?? 1 }));
    }
  } catch (e) {
    console.error(`[${job.kind}]`, text(e));
    return reply(502, { error: "The email could not be sent" });
  }
  await client.from("mail_jobs").update({ sent_at: new Date().toISOString(), message: null }).eq("id", id);
  return reply(200);
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return reply(405, { error: "Use POST" });
  try {
    if (req.headers.has("webhook-signature")) {
      const secret = env("SEND_EMAIL_HOOK_SECRET");
      return secret ? await authEmail(req, secret) : reply(500, { error: "SEND_EMAIL_HOOK_SECRET is not set" });
    }
    const { job } = await req.json().catch(() => ({}));
    return /^[0-9a-f-]{36}$/.test(String(job)) ? await runJob(job) : reply(400, { error: "That request was not valid" });
  } catch (e) {
    console.error("[mailer]", text(e));
    return reply(500, { error: "Something went wrong" });
  }
});
