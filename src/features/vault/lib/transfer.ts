/** Moving data in and out: password CSVs from other apps, and Kryptes backups. */
import { readCsv, writeCsv } from "./csv";
import { fromB64, KDF_ITERATIONS, openText, passwordKey, random, seal, toB64 } from "./crypto";
import type { Item, Kind, PasswordData } from "./items";
import { cleanSecret, isSecret, type OtpEntry, readOtpText } from "./totp";

/** Column names used by Chrome, Edge, Firefox, Safari, Bitwarden, LastPass, 1Password, Dashlane, KeePass and Proton Pass. */
const COLUMNS = {
  title: ["name", "title", "account"],
  url: ["url", "login_uri", "website", "web site", "login url", "urls"],
  username: ["username", "login_username", "user name", "login name", "login", "email"],
  password: ["password", "login_password"],
  notes: ["note", "notes", "extra", "comments"],
  otp: ["totp", "login_totp", "otpauth", "otpsecret", "otp"],
  category: ["category", "folder", "grouping", "group", "vault"],
};

export function readPasswordCsv(text: string): { passwords: PasswordData[]; codes: OtpEntry[] } {
  const [head = [], ...rows] = readCsv(text);
  const names = head.map((h) => h.toLowerCase().trim());
  const col = Object.fromEntries(Object.entries(COLUMNS).map(([k, list]) => [k, list.map((n) => names.indexOf(n)).find((i) => i >= 0) ?? -1])) as Record<keyof typeof COLUMNS, number>;
  if (col.password < 0) throw new Error("This file has no password column. Export your passwords as CSV from the other app and try again.");
  const passwords: PasswordData[] = [];
  const codes: OtpEntry[] = [];
  for (const r of rows) {
    const get = (k: keyof typeof COLUMNS) => (col[k] >= 0 ? (r[col[k]] ?? "") : "");
    if (!get("password") && !get("username")) continue;
    const url = get("url");
    const title = get("title") || url.replace(/^https?:\/\/(www\.)?/, "").split("/")[0] || "Untitled";
    passwords.push({ title, url, username: get("username"), password: get("password"), notes: get("notes"), category: get("category") || "Other" });
    const otp = get("otp");
    if (/^otpauth:/i.test(otp)) {
      try {
        codes.push(...readOtpText(otp));
      } catch {
        // An unreadable 2FA column should not lose the password beside it
      }
    } else if (isSecret(otp)) codes.push({ issuer: title, account: get("username"), secret: cleanSecret(otp), algorithm: "SHA-1", digits: 6, period: 30 });
  }
  if (!passwords.length) throw new Error("No passwords were found in this file.");
  return { passwords, codes };
}

export const passwordCsv = (items: Item<"password">[]) =>
  writeCsv([["name", "url", "username", "password", "note"], ...items.map(({ data: d }) => [d.title, d.url, d.username, d.password, d.notes])]);

type Backup = { format: "kryptes-backup"; version: 1; iterations: number; salt: string; iv: string; ciphertext: string };
type Entry = { kind: Kind; data: object };

/** Files are left out: their contents live in storage, not in this list. */
export async function makeBackup(items: Item[], password: string): Promise<string> {
  const salt = random(16);
  const entries: Entry[] = items.filter((i) => i.kind !== "zk_document").map(({ kind, data }) => ({ kind, data }));
  const box = await seal(await passwordKey(password, salt), JSON.stringify(entries), "kryptes-backup");
  return JSON.stringify({ format: "kryptes-backup", version: 1, iterations: KDF_ITERATIONS, salt: toB64(salt), ...box } satisfies Backup);
}

const KINDS: Kind[] = ["password", "secret", "card", "bank", "totp", "statement", "record", "prefs"];

export async function readBackup(text: string, password: string): Promise<Entry[]> {
  let b: Backup;
  try {
    b = JSON.parse(text);
  } catch {
    throw new Error("This is not a Kryptes backup file.");
  }
  if (b?.format !== "kryptes-backup" || b.version !== 1 || !(b.iterations <= 10_000_000)) throw new Error("This is not a Kryptes backup file.");
  const key = await passwordKey(password, fromB64(b.salt), b.iterations);
  const plain = await openText(key, b, "kryptes-backup").catch(() => null);
  if (plain === null) throw new Error("That password does not open this backup.");
  return (JSON.parse(plain) as Entry[]).filter((e) => KINDS.includes(e.kind));
}

export function save(content: Blob | string, name: string) {
  const url = URL.createObjectURL(typeof content === "string" ? new Blob([content]) : content);
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  // Safari starts the download after this tick
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
