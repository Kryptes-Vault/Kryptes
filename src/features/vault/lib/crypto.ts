/**
 * Vault cryptography. Everything here runs in the browser through Web Crypto.
 *
 * A random 256-bit vault key encrypts every item. The server only ever stores that key wrapped:
 * once by a key derived from the master password, once by the recovery key. Changing the master
 * password therefore re-wraps one key and never touches the items.
 */

const utf8 = new TextEncoder();
export type Bytes = Uint8Array<ArrayBuffer>;

/** OWASP's floor for PBKDF2-HMAC-SHA256. A stored value below this is refused, so a tampered row cannot weaken it. */
export const KDF_ITERATIONS = 600_000;
export const LEGACY_ITERATIONS = 100_000;
export const ITEM_VERSION = "v3_vault_key";

export const toB64 = (bytes: Uint8Array) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
export const fromB64 = (b64: string): Bytes => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
export const random = (n: number): Bytes => crypto.getRandomValues(new Uint8Array(n));

export type Sealed = { iv: string; ciphertext: string };

export const importKey = (raw: Bytes, extractable = false) =>
  crypto.subtle.importKey("raw", raw, "AES-GCM", extractable, ["encrypt", "decrypt"]);

/** `context` is authenticated but not secret: a ciphertext moved to another row or account will not open. */
export async function seal(key: CryptoKey, plain: string | Bytes, context = ""): Promise<Sealed> {
  const iv = random(12);
  const data = typeof plain === "string" ? utf8.encode(plain) : plain;
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: utf8.encode(context) }, key, data);
  return { iv: toB64(iv), ciphertext: toB64(new Uint8Array(ct)) };
}

export async function openBytes(key: CryptoKey, box: Sealed, context = ""): Promise<Bytes> {
  const params = { name: "AES-GCM", iv: fromB64(box.iv), additionalData: utf8.encode(context) };
  return new Uint8Array(await crypto.subtle.decrypt(params, key, fromB64(box.ciphertext)));
}
export const openText = async (key: CryptoKey, box: Sealed, context = "") =>
  new TextDecoder().decode(await openBytes(key, box, context));

/* ---------- keys that wrap the vault key ---------- */

export async function passwordKey(password: string, salt: Bytes, iterations = KDF_ITERATIONS) {
  const raw = await crypto.subtle.importKey("raw", utf8.encode(password.normalize("NFKC")), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations, hash: "SHA-256" }, raw, { name: "AES-GCM", length: 256 }, false, [
    "encrypt",
    "decrypt",
  ]);
}

/** For inputs that are already random (recovery key, passkey output): HKDF, no stretching needed. */
export async function strongKey(secret: Bytes, purpose: string) {
  const raw = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: utf8.encode(`kryptes ${purpose}`) },
    raw,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/* ---------- recovery key: 160 random bits in Crockford base32, eight groups of four ---------- */

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export function newRecoveryKey() {
  const chars = Array.from(random(32), (b) => CROCKFORD[b & 31]).join("");
  return chars.match(/.{4}/g)!.join("-");
}
export function readRecoveryKey(typed: string): Bytes | null {
  const clean = typed.toUpperCase().replace(/[^0-9A-Z]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  return clean.length === 32 && [...clean].every((c) => CROCKFORD.includes(c)) ? utf8.encode(clean) : null;
}

/* ---------- the account's key record ---------- */

export type KeyRecord = {
  user_id: string;
  iterations: number;
  salt: string;
  wrapped_key: string;
  wrapped_iv: string;
  recovery_key: string;
  recovery_iv: string;
};

const wrapContext = (userId: string, by: string) => `${userId}:vault-key:${by}`;

export async function wrapWithPassword(userId: string, raw: Bytes, password: string) {
  const salt = random(16);
  const box = await seal(await passwordKey(password, salt), raw, wrapContext(userId, "password"));
  return { iterations: KDF_ITERATIONS, salt: toB64(salt), wrapped_key: box.ciphertext, wrapped_iv: box.iv };
}
export async function wrapWithRecovery(userId: string, raw: Bytes, recovery: string) {
  const box = await seal(await strongKey(readRecoveryKey(recovery)!, "recovery"), raw, wrapContext(userId, "recovery"));
  return { recovery_key: box.ciphertext, recovery_iv: box.iv };
}

/** Raw vault key, or null when the password is wrong. */
export async function unwrapWithPassword(rec: KeyRecord, password: string): Promise<Bytes | null> {
  if (rec.iterations < KDF_ITERATIONS) throw new Error("This vault's key settings look tampered with. Nothing was unlocked.");
  const key = await passwordKey(password, fromB64(rec.salt), rec.iterations);
  return openBytes(key, { iv: rec.wrapped_iv, ciphertext: rec.wrapped_key }, wrapContext(rec.user_id, "password")).catch(() => null);
}
export async function unwrapWithRecovery(rec: KeyRecord, recovery: string): Promise<Bytes | null> {
  const secret = readRecoveryKey(recovery);
  if (!secret) return null;
  const box = { iv: rec.recovery_iv, ciphertext: rec.recovery_key };
  return openBytes(await strongKey(secret, "recovery"), box, wrapContext(rec.user_id, "recovery")).catch(() => null);
}

/* ---------- emergency sheet: the same kind of key as the recovery key, printed for the family ---------- */

const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");
export const sha256 = async (text: string) => hex(await crypto.subtle.digest("SHA-256", utf8.encode(text)));

export async function wrapWithSheet(userId: string, raw: Bytes, key: string) {
  return seal(await strongKey(readRecoveryKey(key)!, "emergency"), raw, wrapContext(userId, "emergency"));
}
export const unwrapWithSheet = async (userId: string, box: Sealed, key: string) =>
  openBytes(await strongKey(readRecoveryKey(key)!, "emergency"), box, wrapContext(userId, "emergency")).catch(() => null);
/** What the server is told instead of the key. It finds the sheet's row, and the key cannot be worked out from it. */
export async function emergencyToken(key: string) {
  const raw = await crypto.subtle.importKey("raw", readRecoveryKey(key)!, "HKDF", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: utf8.encode("kryptes emergency token") }, raw, 256));
}

/* ---------- files: [12-byte IV | ciphertext], one random key per file ---------- */

export async function sealFile(data: ArrayBuffer): Promise<{ blob: Blob; key: string }> {
  const raw = random(32);
  const iv = random(12);
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await importKey(raw), data);
  return { blob: new Blob([iv, ct], { type: "application/octet-stream" }), key: toB64(raw) };
}
export async function openFile(data: ArrayBuffer, key: string, mime: string): Promise<Blob> {
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: data.slice(0, 12) }, await importKey(fromB64(key)), data.slice(12));
  return new Blob([plain], { type: mime });
}

/* ---------- one-time links: the key travels only in the URL fragment ---------- */

const urlSafe = (b64: string) => b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const urlUnsafe = (s: string) => s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=");

export async function sealForLink(plain: string) {
  const raw = random(32);
  const box = await seal(await importKey(raw), plain);
  return { packed: JSON.stringify({ v: 1, ...box }), fragment: urlSafe(toB64(raw)) };
}
/** Throws on a malformed fragment, so a bad link is caught before the secret is burned. */
export async function linkKey(fragment: string) {
  const raw = fromB64(urlUnsafe(fragment));
  if (raw.length !== 32) throw new Error("This link is incomplete. Ask for the full link, including the part after #.");
  return importKey(raw);
}
export const openFromLink = async (packed: string, key: CryptoKey) => openText(key, JSON.parse(packed) as Sealed);

/* ---------- passwords ---------- */

const SETS = { upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ", lower: "abcdefghijklmnopqrstuvwxyz", digits: "0123456789", symbols: "!@#$%^&*()_+-=[]{}|;:,.<>?" };
export type PasswordOptions = { length: number } & Record<keyof typeof SETS, boolean>;

/** Unbiased pick: values past the last full multiple are thrown away. */
function pick(n: number) {
  const limit = Math.floor(2 ** 32 / n) * n;
  const one = new Uint32Array(1);
  do crypto.getRandomValues(one);
  while (one[0] >= limit);
  return one[0] % n;
}
export function generatePassword(o: PasswordOptions) {
  const sets = (Object.keys(SETS) as (keyof typeof SETS)[]).filter((k) => o[k]).map((k) => SETS[k]);
  if (!sets.length) sets.push(SETS.lower);
  const all = sets.join("");
  const chars = [...sets.map((s) => s[pick(s.length)]), ...Array.from({ length: Math.max(0, o.length - sets.length) }, () => all[pick(all.length)])];
  for (let i = chars.length - 1; i > 0; i--) {
    const j = pick(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}
