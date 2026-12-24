/** Time-based one-time codes (RFC 6238), otpauth:// links and Google Authenticator export codes. */
import { type Bytes, fromB64 } from "./crypto";

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export type Algorithm = "SHA-1" | "SHA-256" | "SHA-512";
export type OtpEntry = { issuer: string; account: string; secret: string; algorithm: Algorithm; digits: number; period: number };

export const cleanSecret = (s: string) => s.replace(/[\s=-]/g, "").toUpperCase();
export const isSecret = (s: string) => /^[A-Z2-7]{8,}$/.test(cleanSecret(s));

export function fromBase32(s: string): Bytes {
  const out: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const c of cleanSecret(s)) {
    buffer = ((buffer << 5) | BASE32.indexOf(c)) & 0xffff;
    bits += 5;
    if (bits >= 8) out.push((buffer >> (bits -= 8)) & 255);
  }
  return Uint8Array.from(out);
}
export function toBase32(bytes: Uint8Array) {
  let bits = "";
  for (const b of bytes) bits += b.toString(2).padStart(8, "0");
  return (bits.match(/.{1,5}/g) ?? []).map((g) => BASE32[parseInt(g.padEnd(5, "0"), 2)]).join("");
}

export async function otpCode(e: Pick<OtpEntry, "secret" | "algorithm" | "digits" | "period">, atMs: number) {
  const key = await crypto.subtle.importKey("raw", fromBase32(e.secret), { name: "HMAC", hash: e.algorithm }, false, ["sign"]);
  const counter = new DataView(new ArrayBuffer(8));
  counter.setBigUint64(0, BigInt(Math.floor(atMs / 1000 / e.period)));
  const mac = new DataView(await crypto.subtle.sign("HMAC", key, counter.buffer));
  const code = mac.getUint32(mac.getUint8(mac.byteLength - 1) & 15) & 0x7fffffff;
  return String(code % 10 ** e.digits).padStart(e.digits, "0");
}

const ALGORITHMS: Record<string, Algorithm> = { SHA1: "SHA-1", SHA256: "SHA-256", SHA512: "SHA-512" };

function readOtpauth(uri: string): OtpEntry {
  const u = new URL(uri);
  if (!/^\/*totp\//i.test(u.href.slice("otpauth:".length))) throw new Error("Only time-based codes are supported, and this one is counter-based.");
  const label = decodeURIComponent(u.href.slice("otpauth:".length).replace(/^\/*totp\//i, "").split("?")[0]);
  const [before, ...after] = label.split(":");
  const secret = cleanSecret(u.searchParams.get("secret") ?? "");
  if (!isSecret(secret)) throw new Error("This code has no valid setup key in it.");
  const algorithm = ALGORITHMS[(u.searchParams.get("algorithm") ?? "SHA1").toUpperCase().replace("-", "")];
  const digits = Number(u.searchParams.get("digits") ?? 6);
  const period = Number(u.searchParams.get("period") ?? 30);
  if (!algorithm || !(digits >= 6 && digits <= 8) || !(period >= 10 && period <= 300)) throw new Error("This code uses settings Kryptes does not support.");
  return {
    issuer: u.searchParams.get("issuer") || (after.length ? before.trim() : ""),
    account: (after.length ? after.join(":") : before).trim(),
    secret, algorithm, digits, period,
  };
}

/** The few protobuf wire types Google Authenticator's export uses. */
function* fields(b: Uint8Array): Generator<[number, number | Uint8Array]> {
  let i = 0;
  const varint = () => {
    let v = 0;
    for (let shift = 0; ; shift += 7) {
      if (i >= b.length) throw new Error("This export code is damaged.");
      const byte = b[i++];
      v += (byte & 127) * 2 ** shift;
      if (byte < 128) return v;
    }
  };
  while (i < b.length) {
    const tag = varint();
    if ((tag & 7) === 0) yield [tag >> 3, varint()];
    else if ((tag & 7) === 2) {
      const len = varint();
      yield [tag >> 3, b.subarray(i, (i += len))];
    } else throw new Error("This export code is damaged.");
  }
}

function readGoogleExport(uri: string): OtpEntry[] {
  // URLSearchParams turns "+" into a space, and base64 needs it back
  const data = (new URL(uri).searchParams.get("data") ?? "").replace(/ /g, "+");
  const text = new TextDecoder();
  const out: OtpEntry[] = [];
  for (const [n, v] of fields(fromB64(data))) {
    if (n !== 1 || typeof v === "number") continue;
    const e: OtpEntry & { type: number } = { issuer: "", account: "", secret: "", algorithm: "SHA-1", digits: 6, period: 30, type: 2 };
    for (const [f, x] of fields(v)) {
      if (f === 1) e.secret = toBase32(x as Uint8Array);
      else if (f === 2) e.account = text.decode(x as Uint8Array);
      else if (f === 3) e.issuer = text.decode(x as Uint8Array);
      else if (f === 4) e.algorithm = x === 2 ? "SHA-256" : x === 3 ? "SHA-512" : "SHA-1";
      else if (f === 5) e.digits = x === 2 ? 8 : 6;
      else if (f === 6) e.type = x as number;
    }
    const { type, ...entry } = e;
    if (type !== 2) continue;
    if (!entry.issuer && entry.account.includes(":")) [entry.issuer, entry.account] = entry.account.split(/:(.*)/s).map((s) => s.trim());
    out.push(entry);
  }
  return out;
}

/** Reads a setup link or the text of a scanned QR code. Throws with a message fit to show. */
export function readOtpText(text: string): OtpEntry[] {
  const t = text.trim();
  const entries = /^otpauth-migration:/i.test(t) ? readGoogleExport(t) : /^otpauth:/i.test(t) ? [readOtpauth(t)] : [];
  if (!entries.length) throw new Error("No 2FA setup code was found in that.");
  return entries;
}
