/** Holds the open vault. The key lives in memory only: closing the tab, signing out or locking drops it. */
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { type Bytes, importKey, type KeyRecord, newRecoveryKey, random, unwrapWithPassword, unwrapWithRecovery, wrapWithPassword, wrapWithRecovery } from "./lib/crypto";
import { api, wakeServer } from "./lib/api";
import { type Emergency, type Scope, sheetRequest } from "./lib/emergency";
import { deleteRow, fetchRows, insertItems, type Item, type Kind, logAction, ofKind, openRows, type PrefsData, type Row, updateItem } from "./lib/items";
import { lockedByOldPassword, moveOldCodes, moveOldItems, opensAnyOldItem } from "./lib/legacy";
import { say } from "./ui";
import { addPasskey, unlockWithPasskey } from "./lib/passkey";

type Status = "loading" | "error" | "setup" | "locked" | "open";
type DataOf<K extends Kind> = Item<K>["data"];

export const DEFAULT_PREFS: PrefsData = {
  folders: ["General", "Government", "Education", "Vehicle", "Certificates"],
  categories: ["Social", "Work", "Shopping", "Finance", "Other"],
  rules: {},
  ignored: [],
};
const LOCK_SLOT = "kryptes.autolock";
/** Minutes. 0 means only when the tab closes. */
export const LOCK_CHOICES = [1, 5, 15, 60, 0];

function useVaultState(userId: string) {
  const [status, setStatus] = useState<Status>("loading");
  const [error, setError] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [stuck, setStuck] = useState<Row[]>([]);
  const [ready, setReady] = useState(false);
  const [hasOldPasswordItems, setHasOld] = useState(false);
  const [autoLock, setAutoLockState] = useState(() => Number(localStorage.getItem(LOCK_SLOT) ?? 15));
  /** undefined until it is known, null when there is no sheet */
  const [emergency, setEmergency] = useState<Emergency | null>();
  const [emergencyError, setEmergencyError] = useState("");
  const record = useRef<KeyRecord | null>(null);
  const key = useRef<CryptoKey | null>(null);
  /** Rows already opened, by id. A row is opened again only when its IV has changed. */
  const seen = useRef(new Map<string, { iv: string; item: Item }>());

  const check = useCallback(async () => {
    setStatus("loading");
    const { data, error } = await supabase.from("vault_keys").select("*").eq("user_id", userId).maybeSingle();
    if (error) {
      setError(error.code === "PGRST205" || error.code === "42P01" ? "The database is missing the vault_keys table. Run migration 008 in Supabase." : error.message);
      return setStatus("error");
    }
    record.current = data as KeyRecord | null;
    if (!data) {
      const { count } = await supabase.from("vault_items").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("encryption_version", "v2_pbkdf2");
      setHasOld(!!count);
    }
    setStatus(data ? "locked" : "setup");
  }, [userId]);

  useEffect(() => void check(), [check]);
  useEffect(wakeServer, []);

  const reload = useCallback(async () => {
    const k = key.current;
    if (!k) return;
    const rows = await fetchRows(userId);
    const fresh = rows.filter((r) => seen.current.get(r.id)?.iv !== r.iv);
    const opened = await openRows(k, fresh);
    // The vault may have been locked while this was running
    if (key.current !== k) return;
    const ivs = new Map(rows.map((r) => [r.id, r.iv]));
    for (const id of seen.current.keys()) if (!ivs.has(id)) seen.current.delete(id);
    for (const item of opened.items) seen.current.set(item.id, { iv: ivs.get(item.id)!, item });
    setItems([...seen.current.values()].map((s) => s.item).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
    setStuck(opened.stuck);
    setReady(true);
    return opened.stuck;
  }, [userId]);

  const lock = useCallback(() => {
    if (!key.current) return;
    key.current = null;
    seen.current.clear();
    setItems([]);
    setStuck([]);
    setReady(false);
    setStatus("locked");
  }, []);

  const open = useCallback(
    async (raw: Bytes, password: string | null) => {
      key.current = await importKey(raw);
      setStatus("open");
      void logAction(userId, "unlock");
      try {
        const old = await reload();
        let moved = key.current ? await moveOldCodes(key.current, userId) : 0;
        if (old?.length && key.current) moved += await moveOldItems(key.current, userId, old, password);
        if (moved) await reload();
      } catch (e) {
        setError((e as Error).message);
      }
    },
    [userId, reload],
  );

  // Another device or tab changed something
  useEffect(() => {
    if (status !== "open") return;
    let timer = 0;
    const channel = supabase
      .channel(`vault:${userId}:${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "vault_items", filter: `user_id=eq.${userId}` }, () => {
        clearTimeout(timer);
        timer = window.setTimeout(() => void reload().catch(() => {}), 800);
      })
      .subscribe();
    return () => {
      clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [status, userId, reload]);

  const loadEmergency = useCallback(async () => {
    const { data, error } = await supabase.from("emergency_access").select("scope, wait_days, created_at, requested_at, opened_at, stopped_at, practised_at").eq("user_id", userId).maybeSingle();
    if (error) return setEmergencyError(error.code === "PGRST205" || error.code === "42P01" ? "The database is missing the emergency_access table. Run migration 009 in Supabase." : error.code === "42703" ? "The database is missing a column. Run migration 014 in Supabase." : `Emergency access could not be checked: ${error.message}`);
    setEmergencyError("");
    setEmergency(data as Emergency | null);
  }, [userId]);
  // Checked on unlocking, on coming back to the tab, and now and then, so a request is not missed
  useEffect(() => {
    if (status !== "open") return;
    const look = () => void loadEmergency();
    look();
    const timer = setInterval(look, 5 * 60_000);
    const back = () => document.visibilityState === "visible" && look();
    window.addEventListener("focus", look);
    // Phones do not always send "focus" when someone comes back from another app
    document.addEventListener("visibilitychange", back);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", look);
      document.removeEventListener("visibilitychange", back);
    };
  }, [status, loadEmergency]);

  useEffect(() => {
    if (status !== "open" || !autoLock) return;
    let last = Date.now();
    const touch = () => (last = Date.now());
    const events = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"] as const;
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    // Compares clock times, so a laptop that slept past the limit locks as soon as it wakes
    const timer = setInterval(() => Date.now() - last > autoLock * 60_000 && lock(), 2000);
    return () => {
      clearInterval(timer);
      events.forEach((e) => window.removeEventListener(e, touch));
    };
  }, [status, autoLock, lock]);

  const saveRecord = async (change: Partial<KeyRecord>) => {
    const { data, error } = await supabase.from("vault_keys").update(change).eq("user_id", userId).select("*").maybeSingle();
    if (error || !data) throw new Error(error?.message ?? "Your key record is missing. Reload and try again.");
    record.current = data as KeyRecord;
  };
  const rawKey = async (password: string) => {
    const raw = await unwrapWithPassword(record.current!, password);
    if (!raw) throw new Error("That is not your master password.");
    return raw;
  };

  const unlocked = () => {
    if (!key.current) throw new Error("The vault locked before this was saved. Unlock it and try again.");
    return key.current;
  };
  /** The change is already saved, so a failure here must not look like a failed save. */
  const refresh = () => reload().then(() => setError(""), (e) => setError(`Your change was saved, but the list is out of date. ${say(e)}`));

  const actions = {
    check, lock, reload,

    /** Returns the recovery key and a function that opens the vault once the person has saved it. */
    async setup(password: string, ignoreOld: boolean) {
      if (hasOldPasswordItems && !ignoreOld && !(await opensAnyOldItem(await fetchRows(userId), password)))
        throw new Error("That does not open the passwords you saved before. Use the master password you used then.");
      const raw = random(32);
      const recovery = newRecoveryKey();
      const row = { user_id: userId, ...(await wrapWithPassword(userId, raw, password)), ...(await wrapWithRecovery(userId, raw, recovery)) };
      const { error } = await supabase.from("vault_keys").insert(row);
      if (error) {
        if (error.code === "23505") void check();
        throw new Error(error.code === "23505" ? "This vault was already set up in another tab. Unlock it with that password." : `Could not create the vault: ${error.message}`);
      }
      record.current = row;
      return { recovery, enter: () => open(raw, password) };
    },
    async unlock(password: string) {
      await open(await rawKey(password), password);
    },
    async unlockWithRecovery(recovery: string, newPassword: string) {
      const raw = await unwrapWithRecovery(record.current!, recovery);
      if (!raw) throw new Error("That recovery key does not open this vault. Check each group of letters.");
      await saveRecord(await wrapWithPassword(userId, raw, newPassword));
      void logAction(userId, "password_change");
      await open(raw, newPassword);
    },
    async unlockWithPasskey() {
      await open(await unlockWithPasskey(userId), null);
    },
    async addPasskey(password: string, label: string) {
      await addPasskey(userId, label, await rawKey(password));
    },
    async changePassword(current: string, next: string) {
      await saveRecord(await wrapWithPassword(userId, await rawKey(current), next));
      void logAction(userId, "password_change");
    },
    async replaceRecovery(password: string) {
      const recovery = newRecoveryKey();
      await saveRecord(await wrapWithRecovery(userId, await rawKey(password), recovery));
      return recovery;
    },
    async confirmPassword(password: string) {
      await rawKey(password);
    },
    /** Returns the key to print. It is not kept anywhere. */
    async makeSheet(password: string, scope: Scope, waitDays: number) {
      const sheet = newRecoveryKey();
      await api("/api/emergency", { method: "POST", body: JSON.stringify(await sheetRequest(userId, await rawKey(password), sheet, scope, waitDays)) });
      void logAction(userId, "emergency_setup");
      await loadEmergency();
      return sheet;
    },
    /** Goes straight to the database, so it works even when the server is down. */
    async stopSheet(cancel: boolean) {
      const table = supabase.from("emergency_access");
      const { data, error } = await (cancel ? table.delete() : table.update({ requested_at: null, opened_at: null, stopped_at: new Date().toISOString() })).eq("user_id", userId).select("user_id");
      if (error || !data?.length) throw new Error("This could not be stopped. Check your connection and try again.");
      void logAction(userId, "emergency_stop");
      await loadEmergency();
    },
    async openOldItems(password: string) {
      const moved = await moveOldItems(key.current!, userId, stuck, password);
      await reload();
      return moved;
    },

    async add<K extends Kind>(kind: K, ...list: DataOf<K>[]) {
      const ids = await insertItems(unlocked(), userId, kind, list as never);
      if (kind !== "prefs") void logAction(userId, list.length > 1 ? "import" : "create", kind, list.length > 1 ? undefined : ids[0]);
      await refresh();
      return ids;
    },
    async update<K extends Kind>(item: Item<K>, data: DataOf<K>) {
      await updateItem(unlocked(), userId, item.id, item.kind as K, data as never);
      if (item.kind !== "prefs") void logAction(userId, "edit", item.kind, item.id);
      await refresh();
    },
    async remove(id: string, kind?: Kind) {
      await deleteRow(id);
      void logAction(userId, "delete", kind);
      await refresh();
    },
    setAutoLock(minutes: number) {
      localStorage.setItem(LOCK_SLOT, String(minutes));
      setAutoLockState(minutes);
    },
  };

  const saved = useMemo(() => ofKind(items, "prefs")[0], [items]);
  const prefs = useMemo<PrefsData>(() => {
    const p = { ...DEFAULT_PREFS, ...saved?.data };
    const all = (list: string[], used: string[]) => [...new Set([...list, ...used])];
    return {
      ...p,
      folders: all(p.folders, ofKind(items, "zk_document").map((i) => i.data.folder)),
      categories: all(p.categories, ofKind(items, "password").map((i) => i.data.category)),
    };
  }, [saved, items]);
  const setPrefs = (change: Partial<PrefsData>) => {
    const next = { ...prefs, ...change };
    return saved ? actions.update(saved, next) : actions.add("prefs", next).then(() => {});
  };

  return { userId, status, error, items, stuck, ready, hasOldPasswordItems, autoLock, prefs, setPrefs, lockedByOldPassword, emergency, emergencyError, ...actions };
}

type Vault = ReturnType<typeof useVaultState>;
const VaultContext = createContext<Vault | null>(null);

export function VaultProvider({ userId, children }: { userId: string; children: ReactNode }) {
  return <VaultContext.Provider value={useVaultState(userId)}>{children}</VaultContext.Provider>;
}
export function useVault(): Vault {
  const vault = useContext(VaultContext);
  if (!vault) throw new Error("useVault needs a VaultProvider above it");
  return vault;
}
export const useItems = <K extends Kind>(kind: K) => {
  const { items } = useVault();
  return useMemo(() => ofKind(items, kind), [items, kind]);
};
