/** Cards and bank accounts from older versions were encrypted with the server's own key. This opens them once so the browser can encrypt them properly. */
import { createDecipheriv } from "node:crypto";
import type { Request, Response } from "express";
import { admin } from "./supabaseAdmin";

type Row = { id: string; item_type: string; title: string | null; iv: string; ciphertext: string };

export function openRow(row: Pick<Row, "iv" | "ciphertext">, keyHex: string): Record<string, unknown> {
  const [tag, data] = row.ciphertext.split(":");
  const d = createDecipheriv("aes-256-gcm", Buffer.from(keyHex, "hex"), Buffer.from(row.iv, "hex"));
  d.setAuthTag(Buffer.from(tag, "hex"));
  return JSON.parse(d.update(data, "hex", "utf8") + d.final("utf8"));
}

export async function legacyItems(_req: Request, res: Response) {
  const key = process.env.REDIS_CACHE_KEY?.trim() ?? "";
  if (!/^[0-9a-f]{64}$/i.test(key)) return void res.status(503).json({ error: "The key for older items is not set on the server." });
  const { data, error } = await admin()
    .from("vault_items")
    .select("id, item_type, title, iv, ciphertext")
    .eq("user_id", res.locals.userId)
    .eq("encryption_version", "server_aes256_gcm_v1");
  if (error) throw new Error(error.message);
  const items = (data as Row[]).flatMap((r) => {
    try {
      return [{ id: r.id, kind: r.item_type, title: r.title ?? "", data: openRow(r, key) }];
    } catch {
      console.warn(`[legacy] item ${r.id} does not open with this key`);
      return [];
    }
  });
  res.json({ items });
}
