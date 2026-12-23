/** Real Web Crypto for the page's live demos. Nothing here leaves the visitor's browser. */

const text = new TextEncoder();
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));

export type Locked = { salt: Uint8Array; iv: Uint8Array; data: Uint8Array; shown: string };

async function keyFrom(password: string, salt: Uint8Array) {
  const raw = await crypto.subtle.importKey("raw", text.encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 100_000, hash: "SHA-256" },
    raw,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function lock(secret: string, password: string): Promise<Locked> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await keyFrom(password, salt), text.encode(secret)));
  return { salt, iv, data, shown: b64(data) };
}

/** Null when the password is wrong: AES-GCM refuses to decrypt */
export async function unlock(locked: Locked, password: string): Promise<string | null> {
  try {
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: locked.iv }, await keyFrom(password, locked.salt), locked.data);
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32(s: string) {
  let bits = "";
  for (const c of s.replace(/[\s=]/g, "").toUpperCase()) bits += BASE32.indexOf(c).toString(2).padStart(5, "0");
  return Uint8Array.from({ length: Math.floor(bits.length / 8) }, (_, i) => parseInt(bits.slice(i * 8, i * 8 + 8), 2));
}

/** Six-digit time-based code, RFC 6238 */
export async function totp(secret: string, atMs: number): Promise<string> {
  const key = await crypto.subtle.importKey("raw", base32(secret), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const counter = new DataView(new ArrayBuffer(8));
  counter.setUint32(4, Math.floor(atMs / 30_000));
  const mac = new DataView(await crypto.subtle.sign("HMAC", key, counter.buffer));
  const code = mac.getUint32(mac.getUint8(19) & 15) & 0x7fffffff;
  return String(code % 1_000_000).padStart(6, "0");
}
