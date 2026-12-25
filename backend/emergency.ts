/**
 * Emergency access. The sheet's key never reaches this server: it sees a value derived from it, which finds the row but
 * cannot unlock it. What the server adds is the wait, the emails to the owner, and handing out only what the owner chose.
 */
import { createHash } from "node:crypto";
import type { Request, Response } from "express";
import { notice, sendMail } from "./mail";
import * as storage from "./storage";
import { admin } from "./supabaseAdmin";

type Row = {
  user_id: string; wrapped_key: string; wrapped_iv: string; scope: "family" | "all"; wait_days: number; created_at: string;
  requested_at: string | null; opened_at: string | null; stopped_at: string | null; practised_at?: string | null;
};
const DAY = 86_400_000;
const KINDS = { family: ["record", "bank", "card", "zk_document"], all: ["record", "bank", "card", "zk_document", "password", "secret", "totp", "statement"] };

const site = () => (process.env.FRONTEND_URL ?? "https://kryptes.vercel.app").replace(/\/$/, "");
const when = (ms: number) => `${new Date(ms).toLocaleString("en-IN", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Kolkata" })} (India time)`;
const table = () => admin().from("emergency_access");
const log = async (user_id: string, action: string) => {
  const { error } = await admin().from("vault_audit_log").insert({ user_id, action, metadata: {} });
  if (error) console.warn("[activity]", error.message);
};
const opensAt = (r: Row) => Date.parse(r.requested_at!) + r.wait_days * DAY;
const canAskFrom = (r: Row) => (r.stopped_at ? Date.parse(r.stopped_at) + DAY : 0);

/* ---------- the owner ---------- */

export async function createSheet(req: Request, res: Response) {
  const { tokenHash, wrappedKey, wrappedIv, scope, waitDays } = req.body ?? {};
  const b64 = (s: unknown) => typeof s === "string" && /^[A-Za-z0-9+/=]{16,120}$/.test(s);
  if (!/^[0-9a-f]{64}$/.test(String(tokenHash)) || !b64(wrappedKey) || !b64(wrappedIv) || !(scope === "family" || scope === "all") || !Number.isInteger(waitDays) || waitDays < 3 || waitDays > 30)
    return void res.status(400).json({ error: "That request was not valid." });
  const { userId, email } = res.locals;
  if (!email) return void res.status(400).json({ error: "Your account has no email address, so we could not warn you. No sheet was made." });
  // Sent first: a sheet must not exist unless its warnings can arrive
  try {
    await sendMail(notice(email, "Your Kryptes emergency sheet is ready", [
      `You made an emergency sheet. If someone uses it, we email you at this address and wait ${waitDays} days before your vault opens to them. You can stop it at any time before then.`,
      "If you did not make this sheet, sign in and cancel it.",
    ], ["Open Kryptes", `${site()}/dashboard/family`]));
  } catch (e) {
    console.error("[emergency email]", (e as Error).message);
    return void res.status(502).json({ error: "We could not send you a test email, so no sheet was made. Try again in a few minutes." });
  }
  const { error } = await table().upsert({
    user_id: userId, token_hash: tokenHash, wrapped_key: wrappedKey, wrapped_iv: wrappedIv, scope, wait_days: waitDays,
    created_at: new Date().toISOString(), requested_at: null, opened_at: null, stopped_at: null,
  }, { onConflict: "user_id" });
  if (error) throw new Error(error.message);
  res.json({ ok: true });
}

/* ---------- whoever holds the sheet ---------- */

const hash = (token: string) => createHash("sha256").update(token).digest("hex");

async function find(req: Request, res: Response): Promise<Row | null> {
  const token = String(req.body?.token ?? "");
  if (/^[0-9a-f]{64}$/.test(token)) {
    const { data, error } = await table().select("*").eq("token_hash", hash(token)).maybeSingle();
    if (error) throw new Error(error.message);
    if (data) return data as Row;
  }
  res.status(404).json({ error: "This key does not match any sheet. Check each letter. If it is right, the owner has cancelled this sheet or made a newer one." });
  return null;
}

async function findOpen(req: Request, res: Response) {
  const row = await find(req, res);
  if (!row) return null;
  if (row.requested_at && Date.now() >= opensAt(row)) return row;
  res.status(403).json({ error: "The waiting period is not over, or the owner stopped it." });
  return null;
}

function state(r: Row) {
  const base = { waitDays: r.wait_days, scope: r.scope };
  if (r.requested_at) return { ...base, state: Date.now() >= opensAt(r) ? "open" : "waiting", at: new Date(opensAt(r)).toISOString() };
  return canAskFrom(r) > Date.now() ? { ...base, state: "stopped", at: new Date(canAskFrom(r)).toISOString() } : { ...base, state: "ready" };
}

export async function sheetStatus(req: Request, res: Response) {
  const row = await find(req, res);
  if (row) res.json(state(row));
}

async function ownerEmail(userId: string) {
  const { data, error } = await admin().auth.admin.getUserById(userId);
  if (error || !data.user?.email) throw new Error(error?.message ?? "The owner has no email address");
  return data.user.email;
}

export async function askToOpen(req: Request, res: Response) {
  const row = await find(req, res);
  if (!row) return;
  if (state(row).state !== "ready") return void res.json(state(row));
  const requested_at = new Date().toISOString();
  // Only one of two simultaneous requests gets a row back
  const { data, error } = await table().update({ requested_at, opened_at: null }).eq("user_id", row.user_id).is("requested_at", null).select("*");
  if (error) throw new Error(error.message);
  const now = { ...row, requested_at };
  if (data?.length) {
    try {
      await sendMail(notice(await ownerEmail(row.user_id), "Someone asked to open your Kryptes vault", [
        "Someone used your emergency sheet and asked to open your vault.",
        `If you do nothing, it opens to them on ${when(opensAt(now))}.`,
        "If you did not expect this, sign in, unlock your vault and stop it.",
      ], ["Stop it", `${site()}/dashboard/family`]));
    } catch (e) {
      // No warning, no wait: the clock may only run once the owner has been told
      console.error("[emergency email]", (e as Error).message);
      const undo = await table().update({ requested_at: null }).eq("user_id", row.user_id).eq("requested_at", requested_at);
      if (undo.error) throw new Error(undo.error.message);
      return void res.status(502).json({ error: "We could not email the owner, so the wait has not started. Try again in a few minutes." });
    }
    await log(row.user_id, "emergency_request");
  }
  res.json(state(now));
}

/** Proves that the sheet works and that its warning arrives. It hands out nothing, not even the locked key. */
export async function practise(req: Request, res: Response) {
  const row = await find(req, res);
  if (!row) return;
  if (state(row).state !== "ready") return void res.json(state(row));
  const before = row.practised_at ?? null;
  // One email a day is enough, however often they practise
  if (before && Date.parse(before) > Math.max(Date.now() - DAY, Date.parse(row.created_at))) return void res.json(state(row));
  const practised_at = new Date().toISOString();
  const mark = (value: string | null, from: string | null) => {
    const change = table().update({ practised_at: value }).eq("user_id", row.user_id);
    return (from ? change.eq("practised_at", from) : change.is("practised_at", null)).select("user_id");
  };
  const { data, error } = await mark(practised_at, before);
  if (error) throw new Error(error.message);
  if (data?.length) {
    try {
      await sendMail(notice(await ownerEmail(row.user_id), "Your family practised with your emergency sheet", [
        "Someone typed the key on your emergency sheet and chose to practise. The sheet works, and this email shows that our warnings reach you.",
        "Nothing was opened and no wait was started. They saw made-up examples only.",
        "If nobody you know did this, someone else has your sheet. Sign in and cancel it.",
      ], ["Open Kryptes", `${site()}/dashboard/family`]));
    } catch (e) {
      // The real thing would fail here too, so this was not a passed practice
      console.error("[emergency email]", (e as Error).message);
      const undo = await mark(before, practised_at);
      if (undo.error) throw new Error(undo.error.message);
      return void res.status(502).json({ error: "The sheet is right, but we could not email the owner. Try the practice again in a few minutes." });
    }
    await log(row.user_id, "emergency_practice");
  }
  res.json(state(row));
}

export async function sheetContents(req: Request, res: Response) {
  const row = await findOpen(req, res);
  if (!row) return;
  const rows: unknown[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin().from("vault_items")
      .select("id, user_id, item_type, ciphertext, iv, encryption_version, created_at, updated_at")
      .eq("user_id", row.user_id).in("item_type", KINDS[row.scope]).order("id").range(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...data);
    if (data.length < 1000) break;
  }
  // The owner may have stopped it while the items were being read
  const { data: first, error } = await table().update({ opened_at: new Date().toISOString() }).eq("user_id", row.user_id).eq("requested_at", row.requested_at!).is("opened_at", null).select("user_id");
  if (error) throw new Error(error.message);
  if (first?.length) {
    await log(row.user_id, "emergency_open");
    ownerEmail(row.user_id)
      .then((to) => sendMail(notice(to, "Your Kryptes vault was opened with your emergency sheet", [
        "The waiting period ended and your vault was opened with your emergency sheet.",
        "If this was a mistake, sign in and stop it, then change the passwords and cards that matter.",
      ], ["Open Kryptes", `${site()}/dashboard/family`])))
      .catch((e: Error) => console.error("[emergency email]", e.message));
  }
  const still = await findOpen(req, res);
  if (still) res.json({ userId: row.user_id, wrappedKey: row.wrapped_key, wrappedIv: row.wrapped_iv, rows });
}

export async function sheetFile(req: Request, res: Response) {
  const row = await findOpen(req, res);
  if (!row) return;
  const key = String(req.body?.objectKey ?? "");
  if (!key.startsWith(`${row.user_id}/`) || !/^[\w-]+\/[\w.-]+$/.test(key) || key.endsWith("/..")) return void res.status(404).json({ error: "That file does not exist." });
  if (!storage.configured()) return void res.status(503).json({ error: "File storage is not set up on the server yet." });
  res.json({ downloadUrl: await storage.downloadUrl(key) });
}
