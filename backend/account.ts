import type { Request, Response } from "express";
import { configured, removeAll } from "./storage";
import { admin } from "./supabaseAdmin";

const TABLES: [table: string, column: string][] = [
  ["vault_items", "user_id"], ["vault_audit_log", "user_id"], ["shared_secrets", "created_by"], ["user_otp_secrets", "user_id"], ["support_grants", "user_id"],
  // Before the keys: a sheet must not outlive the vault it opens
  ["emergency_access", "user_id"],
  // Last, so a failure before this point leaves a vault that still opens
  ["vault_keys", "user_id"],
];

/** Files go first: once the rows are gone, nothing would say which files belonged to this person. */
export async function deleteAccount(req: Request, res: Response) {
  const scope = req.body?.scope;
  if (scope !== "vault" && scope !== "account") return void res.status(400).json({ error: "Say whether to delete the vault or the account." });
  const userId: string = res.locals.userId;
  if (configured()) await removeAll(userId);
  for (const [table, column] of TABLES) {
    const { error } = await admin().from(table).delete().eq(column, userId);
    // PGRST205: this database never had the table
    if (error && error.code !== "PGRST205" && error.code !== "42P01") throw new Error(`${table}: ${error.message}`);
  }
  if (scope === "account") {
    const { error } = await admin().auth.admin.deleteUser(userId);
    if (error) throw new Error(`deleteUser: ${error.message}`);
  }
  res.json({ ok: true });
}
