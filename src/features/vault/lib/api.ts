/** The Kryptes server. It signs file uploads and downloads; vault items go straight to the database. */
import { supabase } from "@/lib/supabase";

/** Empty means same origin: the dev proxy locally, the rewrite in vercel.json when hosted. */
const BASE = (import.meta.env.VITE_BACKEND_URL ?? "").replace(/\/$/, "");

/** While the server starts, the host answers for it with 502 or 503 and a web page. Our own server always answers in JSON. */
const STARTING = 90_000;
const PAUSE = 3_000;

async function call<T>(path: string, init: RequestInit, auth: Record<string, string>): Promise<T> {
  const until = Date.now() + STARTING;
  for (;;) {
    let res: Response;
    try {
      res = await fetch(BASE + path, { ...init, headers: { "Content-Type": "application/json", ...auth }, signal: init.signal ?? AbortSignal.timeout(STARTING) });
    } catch {
      throw new Error("The Kryptes server did not answer. Try again in a minute.");
    }
    const body = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
    if (res.ok && body) return body;
    // Every request here is safe to send twice: each one asks for something new, or sets the same thing again
    const starting = !body && (res.status === 502 || res.status === 503);
    if (!starting || Date.now() + PAUSE > until) throw new Error(body?.error ?? "The Kryptes server is not available right now. Try again in a minute.");
    await new Promise((r) => setTimeout(r, PAUSE));
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error("You are signed out. Sign in again.");
  return call(path, init, { Authorization: `Bearer ${data.session.access_token}` });
}
/** A server that nobody uses goes to sleep and needs up to a minute to start. Called early, so the first upload does not wait. */
export const wakeServer = () => void fetch(`${BASE}/api/health`).catch(() => {});
/** For pages that work without an account. */
export const post = <T>(path: string, body: object) => call<T>(path, { method: "POST", body: JSON.stringify(body) }, {});

export const MAX_FILE = 25 * 1024 * 1024;

export async function putObject(blob: Blob): Promise<string> {
  const { uploadUrl, objectKey } = await api<{ uploadUrl: string; objectKey: string }>("/api/vault/documents/upload-url", { method: "POST" });
  const res = await fetch(uploadUrl, { method: "PUT", body: blob, headers: { "Content-Type": "application/octet-stream" } }).catch(() => null);
  if (!res?.ok) throw new Error("The file could not be stored. Check your connection and try again.");
  return objectKey;
}
export async function getObject(objectKey: string): Promise<ArrayBuffer> {
  const { downloadUrl } = await api<{ downloadUrl: string }>(`/api/vault/documents/download-url?objectKey=${encodeURIComponent(objectKey)}`);
  const res = await fetch(downloadUrl).catch(() => null);
  if (!res?.ok) throw new Error("The file could not be fetched from storage.");
  return res.arrayBuffer();
}
export const removeObject = (objectKey: string) =>
  api(`/api/vault/documents?objectKey=${encodeURIComponent(objectKey)}`, { method: "DELETE" });
