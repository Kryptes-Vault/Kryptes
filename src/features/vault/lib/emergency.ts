/** The emergency sheet, from both sides: making one, and opening a vault with one. The sheet's key never leaves the device. */
import { post } from "./api";
import { type Bytes, emergencyToken, importKey, sha256, unwrapWithSheet, wrapWithSheet } from "./crypto";
import { recordFields } from "./family";
import { type Item, openRows, type Row } from "./items";

export type Scope = "family" | "all";
export type Emergency = { scope: Scope; wait_days: number; created_at: string; requested_at: string | null; opened_at: string | null; stopped_at: string | null };
export const SCOPES: Record<Scope, string> = {
  family: "Family file, bank accounts, cards and documents",
  all: "Everything, including passwords, notes and 2FA codes",
};
export const WAITS = [3, 7, 14, 30];

export const opensAt = (e: Emergency) => new Date(Date.parse(e.requested_at!) + e.wait_days * 86_400_000);
export const showTime = (d: Date | string) => new Date(d).toLocaleString("en-IN", { dateStyle: "long", timeStyle: "short" });

export async function sheetRequest(userId: string, raw: Bytes, key: string, scope: Scope, waitDays: number) {
  const box = await wrapWithSheet(userId, raw, key);
  return { tokenHash: await sha256(await emergencyToken(key)), wrappedKey: box.ciphertext, wrappedIv: box.iv, scope, waitDays };
}

/* ---------- for whoever holds the sheet ---------- */

export type SheetState = { state: "ready" | "waiting" | "stopped" | "open"; at?: string; waitDays: number; scope: Scope };
export const sheetStatus = (token: string) => post<SheetState>("/api/emergency/status", { token });
export const askToOpen = (token: string) => post<SheetState>("/api/emergency/request", { token });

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
