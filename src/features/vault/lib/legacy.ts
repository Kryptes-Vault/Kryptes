/** Moves items saved by earlier versions of Kryptes into the current format, on this device. */
import { supabase } from "@/lib/supabase";
import { api, getObject } from "./api";
import { fromB64, LEGACY_ITERATIONS, openFile, openText, passwordKey } from "./crypto";
import { type BankData, type CardData, insertItems, type Kind, type Row, updateItem } from "./items";
import { cleanSecret, isSecret, type OtpEntry, readOtpText } from "./totp";

const PASSWORD_VERSION = "v2_pbkdf2";
const SERVER_VERSION = "server_aes256_gcm_v1";
const FILE_VERSION = "zk_aes256_gcm_v1";

export const lockedByOldPassword = (r: Row) => r.encryption_version === PASSWORD_VERSION && !!r.salt;
const lockedByServer = (r: Row) => r.encryption_version === SERVER_VERSION;

/** Old rows each carry their own salt, but most share one: derive each key once. */
function opener(password: string) {
  const keys = new Map<string, Promise<CryptoKey>>();
  return (r: Row) => {
    let key = keys.get(r.salt!);
    if (!key) keys.set(r.salt!, (key = passwordKey(password, fromB64(r.salt!), LEGACY_ITERATIONS)));
    return key.then((k) => openText(k, r)).catch(() => null);
  };
}

export async function opensAnyOldItem(rows: Row[], password: string) {
  const open = opener(password);
  for (const r of rows.filter(lockedByOldPassword)) if ((await open(r)) !== null) return true;
  return false;
}

const str = (v: unknown) => (typeof v === "string" ? v : "");

function fromPasswordRow(r: Row, plain: string): [Kind, object] {
  if (r.item_type !== "password") return ["secret", { title: r.title ?? "Note", body: plain }];
  const d = JSON.parse(plain);
  const category = r.category ? r.category[0].toUpperCase() + r.category.slice(1) : "Other";
  return ["password", { title: r.title ?? "Untitled", url: r.website_url ?? "", username: str(d.username), password: str(d.password), category, notes: "" }];
}

function fromServerRow(kind: string, title: string, d: Record<string, unknown>): [Kind, object] | null {
  if (kind === "card") {
    const year = str(d.expYear).slice(-2);
    const extra = [["Account number", str(d.accountNumber)], ["IFSC", str(d.ifscCode)]].filter(([, v]) => v);
    const card: CardData = {
      bank: str(d.bankName) || title, holder: str(d.cardholderName), number: str(d.cardNumber).replace(/\D/g, ""),
      expiry: d.expMonth && year ? `${str(d.expMonth).padStart(2, "0")}/${year}` : "", cvv: str(d.code),
      notes: extra.map((e) => e.join(": ")).join("\n"),
    };
    return ["card", card];
  }
  if (kind === "bank") {
    const bank: BankData = {
      bank: str(d.bankName) || title, holder: "", number: str(d.accountNumber), ifsc: str(d.ifscRouting), accountType: str(d.accountType) || "Savings", notes: "",
    };
    return ["bank", bank];
  }
  return null;
}

/** Returns how many rows were moved. Rows that cannot be opened are left exactly as they were. */
export async function moveOldItems(key: CryptoKey, userId: string, rows: Row[], password: string | null): Promise<number> {
  let moved = 0;
  const save = async (id: string, next: [Kind, object] | null) => {
    if (!next) return;
    await updateItem(key, userId, id, next[0], next[1] as never);
    moved++;
  };

  if (password) {
    const open = opener(password);
    for (const r of rows.filter(lockedByOldPassword)) {
      const plain = await open(r);
      if (plain !== null) await save(r.id, fromPasswordRow(r, plain));
    }
  }

  if (rows.some(lockedByServer)) {
    // Only the server can open these. If it is unreachable they stay put and are tried again next time.
    const res = await api<{ items: { id: string; kind: string; title: string; data: Record<string, unknown> }[] }>("/api/vault/legacy").catch(() => null);
    for (const i of res?.items ?? []) await save(i.id, fromServerRow(i.kind, i.title, i.data));
  }

  const fileKey = sessionStorage.getItem("kryptes_zk_file_key_v1");
  for (const r of fileKey ? rows.filter((x) => x.encryption_version === FILE_VERSION) : []) {
    const m = r.metadata ?? {};
    const objectKey = str(m.objectKey) || r.ciphertext;
    const ext = str(m.fileType).toLowerCase();
    const mime = ext === "pdf" ? "application/pdf" : `image/${ext === "jpg" ? "jpeg" : ext}`;
    // Each old tab made its own key, so try this one on the file before trusting it
    const opens = await getObject(objectKey).then((f) => openFile(f, fileKey, mime)).catch(() => null);
    if (opens) await save(r.id, ["zk_document", { name: r.title ?? "Document", folder: str(m.folder) || "General", mime, size: opens.size, fileKey, objectKey }]);
  }
  return moved;
}

/** Earlier versions stored 2FA secrets as plain text in their own table. Encrypts them, then deletes the readable copies. */
export async function moveOldCodes(key: CryptoKey, userId: string): Promise<number> {
  const { data } = await supabase.from("user_otp_secrets").select("secret").eq("user_id", userId);
  if (!data?.length) return 0;
  const entries = data.map(({ secret }): OtpEntry => {
    try {
      if (/^otpauth/i.test(secret)) return readOtpText(secret)[0];
    } catch {
      // Kept as it is below, so nothing is lost
    }
    return { issuer: "From an earlier version", account: isSecret(secret) ? "" : "This setup key is not valid", secret: cleanSecret(secret), algorithm: "SHA-1", digits: 6, period: 30 };
  });
  await insertItems(key, userId, "totp", entries);
  await supabase.from("user_otp_secrets").delete().eq("user_id", userId);
  return entries.length;
}
