import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import type { Item, Kind, LogAction } from "../lib/items";
import { Button, Empty, Head, Problem } from "../ui";
import { useVault } from "../VaultContext";

type Entry = { id: string; vault_item_id: string | null; action: string; metadata: { item_type?: string } | null; created_at: string };
const PAGE = 50;

const NOUN: Record<Kind, string> = { password: "password", secret: "note", card: "card", bank: "bank account", totp: "2FA code", zk_document: "document", statement: "statement", record: "family file entry", prefs: "settings" };
const VERB: Record<LogAction, string> = {
  create: "Added", edit: "Changed", delete: "Deleted", reveal: "Showed", copy: "Copied", share: "Made a one-time link", download: "Downloaded", import: "Imported",
  export: "Exported a copy of your vault", unlock: "Unlocked the vault", password_change: "Changed the master password",
  emergency_setup: "Made an emergency sheet", emergency_stop: "Stopped emergency access", emergency_request: "Someone asked to open your vault with the emergency sheet", emergency_open: "Your vault was opened with the emergency sheet", emergency_practice: "Someone practised with your emergency sheet",
};

const title = (i: Item) =>
  i.kind === "card" || i.kind === "bank" ? `${i.data.bank} ${i.data.number.slice(-4)}` : i.kind === "totp" ? i.data.issuer : i.kind === "zk_document" || i.kind === "statement" || i.kind === "record" ? i.data.name : i.kind === "prefs" ? "" : i.data.title;

export default function Activity() {
  const { userId, items } = useVault();
  const [rows, setRows] = useState<Entry[]>([]);
  const [more, setMore] = useState(false);
  const [state, setState] = useState<"loading" | "ready">("loading");
  const [error, setError] = useState("");
  const load = useCallback(
    async (from: number) => {
      setState("loading");
      const { data, error } = await supabase.from("vault_audit_log").select("*").eq("user_id", userId).order("created_at", { ascending: false }).range(from, from + PAGE - 1);
      setState("ready");
      if (error) return setError(error.message);
      setError("");
      setRows((r) => [...r.slice(0, from), ...(data as Entry[])]);
      setMore(data.length === PAGE);
    },
    [userId],
  );
  useEffect(() => void load(0), [load]);

  const line = (e: Entry) => {
    const kind = e.metadata?.item_type as Kind | undefined;
    const item = items.find((i) => i.id === e.vault_item_id);
    const verb = VERB[e.action as LogAction] ?? (e.action === "ITEM_CREATED" ? "Added" : e.action);
    if ((!kind && !item) || e.action === "export") return verb;
    if (e.action === "share") return <>{verb} for {item ? <b>{title(item)}</b> : `a ${NOUN[kind!] ?? "item"}`}</>;
    return <>{verb} {e.action === "import" ? `${NOUN[kind!] ?? "item"}s` : item ? <b>{title(item)}</b> : `a ${NOUN[kind!] ?? "item"}`}</>;
  };

  return (
    <>
      <Head title="Activity">Everything done with your vault on any device. The log stores the kind of item, never its name. Names are filled in here, on your device.</Head>
      <Problem>{error}</Problem>
      {rows.length > 0 && (
        <ul className="divide-y border">
          {rows.map((e) => (
            <li key={e.id} className="flex flex-wrap justify-between gap-x-4 px-4 py-3 text-sm">
              <span>{line(e)}</span>
              <time dateTime={e.created_at} className="tabular-nums text-muted-foreground">{new Date(e.created_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</time>
            </li>
          ))}
        </ul>
      )}
      {!rows.length && state === "ready" && !error && <Empty title="No activity yet">Adding, showing, copying and sharing items will be listed here.</Empty>}
      {more && <Button tone="line" className="mt-4" busy={state === "loading"} onClick={() => void load(rows.length)}>Show older</Button>}
    </>
  );
}
