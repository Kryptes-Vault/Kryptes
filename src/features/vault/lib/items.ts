/** Vault items: what each kind holds once opened, and how it is stored. */
import { supabase } from "@/lib/supabase";
import type { Every, Source } from "./family";
import { ITEM_VERSION, openText, seal } from "./crypto";
import type { OtpEntry } from "./totp";

export type PasswordData = { title: string; url: string; username: string; password: string; category: string; notes: string; /** The person said the warnings about this password are not needed. */ fine?: true };
export type NoteData = { title: string; body: string };
export type CardData = { bank: string; holder: string; number: string; expiry: string; cvv: string; notes: string };
/** Missing means nobody has checked yet. */
export type Nominee = "yes" | "no" | "";
export type BankData = { bank: string; holder: string; number: string; ifsc: string; accountType: string; notes: string; nominee?: Nominee; nomineeName?: string };
export type DocumentData = { name: string; folder: string; mime: string; size: number; fileKey: string; objectKey: string };
/** Amounts are whole paise, negative for money out. */
export type Txn = { date: string; text: string; amount: number; category: string };
export type StatementData = { name: string; txns: Txn[] };
export type RecordType = "insurance" | "investment" | "deposit" | "pension" | "locker" | "loan" | "property" | "vehicle" | "id" | "other";
/** One line of the family file. `source` ties it to the statement payments it was found from. */
export type RecordData = {
  type: RecordType; name: string; provider: string; number: string; holder: string; nominee: Nominee; nomineeName: string;
  date: string; notice: number; paper: string; contact: string; documentId: string; notes: string; source?: Source;
  /** For insurance: the premium in paise, how often it is due, and the last time it was paid outside the saved statements. */
  premium?: number; every?: Every | "once"; paid?: string;
};
export type PrefsData = { folders: string[]; categories: string[]; rules: Record<string, string>; ignored: Source[]; /** What the leak check found, by a short mark of each password. */ leaks?: { on: string; times: Record<string, number> } };

type Kinds = {
  password: PasswordData;
  secret: NoteData;
  card: CardData;
  bank: BankData;
  totp: OtpEntry;
  zk_document: DocumentData;
  statement: StatementData;
  record: RecordData;
  prefs: PrefsData;
};
export type Kind = keyof Kinds;
export type Item<K extends Kind = Kind> = { [P in K]: { id: string; kind: P; data: Kinds[P]; createdAt: string; updatedAt: string } }[K];

export type Row = {
  id: string;
  user_id: string;
  item_type: string;
  ciphertext: string;
  iv: string;
  salt: string | null;
  encryption_version: string;
  title: string | null;
  website_url: string | null;
  category: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
};

export const ofKind = <K extends Kind>(items: Item[], kind: K) => items.filter((i) => i.kind === kind) as Item<K>[];
const context = (userId: string, id: string, kind: string) => `${userId}:${id}:${kind}`;

/** Supabase returns at most 1000 rows a request, so read in pages. */
export async function fetchRows(userId: string): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("vault_items")
      .select("*")
      .eq("user_id", userId)
      .order("id")
      .range(from, from + 999);
    if (error) throw failed("Could not load your vault", error);
    rows.push(...(data as Row[]));
    if (data.length < 1000) return rows;
  }
}

/** Items that open with the vault key, and the rows that do not. */
export async function openRows(key: CryptoKey, rows: Row[]): Promise<{ items: Item[]; stuck: Row[] }> {
  const items: Item[] = [];
  const stuck: Row[] = [];
  await Promise.all(
    rows.map(async (r) => {
      try {
        if (r.encryption_version !== ITEM_VERSION) throw new Error("old format");
        const data = JSON.parse(await openText(key, r, context(r.user_id, r.id, r.item_type)));
        items.push({ id: r.id, kind: r.item_type, data, createdAt: r.created_at, updatedAt: r.updated_at } as Item);
      } catch {
        stuck.push(r);
      }
    }),
  );
  items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return { items, stuck };
}

async function encoded<K extends Kind>(key: CryptoKey, userId: string, id: string, kind: K, data: Kinds[K]) {
  return {
    ...(await seal(key, JSON.stringify(data), context(userId, id, kind))),
    item_type: kind,
    encryption_version: ITEM_VERSION,
    // These columns held readable text in older versions; now everything is inside the ciphertext.
    title: null, website_url: null, salt: null, metadata: {}, category: "other",
  };
}

/** Database errors have a code. Without one, the request never got an answer. */
const failed = (what: string, e: { code?: string; message: string }) =>
  new Error(e.code ? `${what}: ${e.message}` : `${what}. Kryptes did not answer. Check your connection and try again.`);
/** The connection broke at a point where nobody can tell whether the item was saved. */
export class Unsure extends Error {}

export async function insertItems<K extends Kind>(key: CryptoKey, userId: string, kind: K, list: Kinds[K][]): Promise<string[]> {
  const rows = await Promise.all(
    list.map(async (data) => {
      const id = crypto.randomUUID();
      return { id, user_id: userId, ...(await encoded(key, userId, id, kind, data)) };
    }),
  );
  const { error } = await supabase.from("vault_items").insert(rows);
  if (error && !error.code) {
    // The answer was lost, not necessarily the item. Looking first avoids saving it twice.
    const { data, error: again } = await supabase.from("vault_items").select("id").eq("id", rows[0].id);
    if (again) throw new Unsure(failed("Could not save", again).message);
    if (!data.length) throw failed("Could not save", error);
  } else if (error) throw failed("Could not save", error);
  return rows.map((r) => r.id);
}

export async function updateItem<K extends Kind>(key: CryptoKey, userId: string, id: string, kind: K, data: Kinds[K]) {
  const { data: changed, error } = await supabase
    .from("vault_items")
    .update(await encoded(key, userId, id, kind, data))
    .eq("id", id)
    .eq("user_id", userId)
    .select("id");
  if (error) throw failed("Could not save", error);
  if (!changed?.length) throw new Error("Could not save: this item no longer exists.");
}

export async function deleteRow(id: string) {
  const { error } = await supabase.from("vault_items").delete().eq("id", id);
  if (error) throw failed("Could not delete", error);
}

/** Activity entries hold the kind of item only. Names stay encrypted with the item. */
export type LogAction = "create" | "edit" | "delete" | "reveal" | "copy" | "share" | "download" | "import" | "export" | "unlock" | "password_change" | "emergency_setup" | "emergency_stop" | "emergency_request" | "emergency_open" | "emergency_practice";
export async function logAction(userId: string, action: LogAction, kind?: Kind, itemId?: string) {
  const { error } = await supabase
    .from("vault_audit_log")
    .insert({ user_id: userId, action, vault_item_id: itemId ?? null, metadata: kind ? { item_type: kind } : {} });
  if (error) console.warn("[activity]", error.message);
}
