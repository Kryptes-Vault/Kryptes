/** The emergency sheet, from both sides: making one, and opening a vault with one. The sheet's key never leaves the device. */
import { post } from "./api";
import { type Bytes, emergencyToken, importKey, sha256, unwrapWithSheet, wrapWithSheet } from "./crypto";
import { recordFields } from "./family";
import { type Item, openRows, type Row } from "./items";

export type Scope = "family" | "all";
export type Emergency = { scope: Scope; wait_days: number; created_at: string; requested_at: string | null; opened_at: string | null; stopped_at: string | null; practised_at: string | null };
export const SCOPES: Record<Scope, string> = {
  family: "Family file, bank accounts, cards and documents",
  all: "Everything, including passwords, notes and 2FA codes",
};
export const WAITS = [3, 7, 14, 30];

export const opensAt = (e: Emergency) => new Date(Date.parse(e.requested_at!) + e.wait_days * DAY);
export const showTime = (d: Date | string) => new Date(d).toLocaleString("en-IN", { dateStyle: "long", timeStyle: "short" });

const DAY = 86_400_000;
/** When the family last practised with this sheet. A time from before it was made belongs to an older one. */
export const practisedOn = (e: Emergency) => (e.practised_at && Date.parse(e.practised_at) > Date.parse(e.created_at) ? new Date(e.practised_at) : null);
/** A week after the sheet is made, then every year. */
export const practiseBy = (e: Emergency) => {
  const last = practisedOn(e);
  return new Date(last ? last.getTime() + 365 * DAY : Date.parse(e.created_at) + 7 * DAY);
};
/** Not while someone is waiting or inside: that comes first, and nobody can practise then. */
export const practiceDue = (e: Emergency | null | undefined, now = new Date()) => !!e && !e.requested_at && practiseBy(e) <= now;

export async function sheetRequest(userId: string, raw: Bytes, key: string, scope: Scope, waitDays: number) {
  const box = await wrapWithSheet(userId, raw, key);
  // Opened once here, so that a sheet which matches is known to open the vault
  const back = await unwrapWithSheet(userId, box, key);
  if (!back || back.some((b, i) => b !== raw[i])) throw new Error("The sheet did not pass its own test. Nothing was changed. Try again.");
  return { tokenHash: await sha256(await emergencyToken(key)), wrappedKey: box.ciphertext, wrappedIv: box.iv, scope, waitDays };
}

/* ---------- for whoever holds the sheet ---------- */

export type SheetState = { state: "ready" | "waiting" | "stopped" | "open"; at?: string; waitDays: number; scope: Scope };
export const sheetStatus = (token: string) => post<SheetState>("/api/emergency/status", { token });
export const askToOpen = (token: string) => post<SheetState>("/api/emergency/request", { token });

export const practise = (token: string) => post<SheetState>("/api/emergency/practise", { token });

/** Made up, and stored nowhere. Shown to a family that is practising. */
export function examples(scope: Scope): Item[] {
  const at = "2026-01-01T00:00:00Z";
  const base = { createdAt: at, updatedAt: at };
  const family: Item[] = [
    { ...base, id: "e1", kind: "record", data: { type: "insurance", name: "LIC policy", provider: "LIC", number: "EXAMPLE 0001", holder: "Example person", nominee: "yes", nomineeName: "Example nominee", date: "", notice: 30, paper: "Steel cupboard, blue folder", contact: "The agent, whose number would be here", documentId: "", notes: "" } },
    { ...base, id: "e2", kind: "bank", data: { bank: "Example Bank", holder: "Example person", number: "0000 0000 0000", ifsc: "EXMP0000000", accountType: "Savings", notes: "Pays the electricity bill and the home loan.", nominee: "yes", nomineeName: "Example nominee" } },
    { ...base, id: "e3", kind: "card", data: { bank: "Example Bank", holder: "EXAMPLE PERSON", number: "0000 0000 0000 0000", expiry: "12/30", cvv: "", notes: "Call the bank to close this card." } },
  ];
  if (scope === "family") return family;
  return [
    ...family,
    { ...base, id: "e4", kind: "password", data: { title: "Electricity bill", url: "example.com", username: "example", password: "not-a-real-password", category: "", notes: "" } },
    { ...base, id: "e5", kind: "secret", data: { title: "Where things are", body: "The locker key is in the study, second drawer." } },
  ];
}

export async function openVault(key: string, token: string): Promise<{ items: Item[]; missed: number }> {
  const r = await post<{ userId: string; wrappedKey: string; wrappedIv: string; rows: Row[] }>("/api/emergency/contents", { token });
  const raw = await unwrapWithSheet(r.userId, { ciphertext: r.wrappedKey, iv: r.wrappedIv }, key);
  if (!raw) throw new Error("The vault could not be opened with this key. Check each letter.");
  const { items, stuck } = await openRows(await importKey(raw), r.rows);
  return { items, missed: stuck.length };
}
export async function sheetFile(token: string, objectKey: string): Promise<ArrayBuffer> {
  const { downloadUrl } = await post<{ downloadUrl: string }>("/api/emergency/file", { token, objectKey });
  const res = await fetch(downloadUrl).catch(() => null);
  if (!res?.ok) throw new Error("The file could not be fetched from storage.");
  return res.arrayBuffer();
}

type Shown = { title: string; fields: { label: string; value: string; secret?: boolean }[]; notes?: string };
/** Everything a family needs from one item. Files, statements and 2FA codes get their own controls. */
export function show(i: Item): Shown {
  const f = (o: Record<string, string | undefined>, hidden: string[] = []) =>
    Object.entries(o).flatMap(([label, value]) => (value ? [{ label, value, secret: hidden.includes(label) }] : []));
  switch (i.kind) {
    case "record":
      return { title: i.data.name, fields: recordFields(i.data).filter((x) => x.label !== "Notes"), notes: i.data.notes };
    case "bank": {
      const d = i.data;
      return { title: d.bank, notes: d.notes, fields: f({ "Account holder": d.holder, "Account number": d.number, IFSC: d.ifsc, Type: d.accountType, Nominee: d.nominee === "yes" ? d.nomineeName || "Yes" : d.nominee === "no" ? "None" : "" }) };
    }
    case "card":
      return { title: `${i.data.bank} card`, notes: i.data.notes, fields: f({ "Name on card": i.data.holder, "Card number": i.data.number, Expiry: i.data.expiry }, ["Card number"]) };
    case "password":
      return { title: i.data.title, notes: i.data.notes, fields: f({ Website: i.data.url, Username: i.data.username, Password: i.data.password }, ["Password"]) };
    case "secret":
      return { title: i.data.title, fields: [], notes: i.data.body };
    case "totp":
      return { title: i.data.issuer, fields: f({ Account: i.data.account }) };
    case "zk_document":
    case "statement":
      return { title: i.data.name, fields: [] };
    default:
      return { title: "", fields: [] };
  }
}
