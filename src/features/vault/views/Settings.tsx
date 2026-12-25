import { type ReactNode, useCallback, useEffect, useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { newPasswordProblem, RecoverySheet } from "../Gate";
import { api, removeObject } from "../lib/api";
import { type Item, type Kind, logAction, ofKind } from "../lib/items";
import { recordFields } from "../lib/family";
import { forgetPasskey, passkeysPossible, savedPasskey } from "../lib/passkey";
import { makeBackup, passwordCsv, readBackup, readPasswordCsv, save } from "../lib/transfer";
import { createLink, LinkReady, type Shared } from "../Share";
import { Button, Confirm, Field, Form, Head, IconButton, Modal, openFile, Pick, SecretField, Tabs, useJob } from "../ui";
import { MailRow } from "../OwnerMail";
import { LOCK_CHOICES, useVault } from "../VaultContext";

function Row({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="flex flex-wrap items-center justify-between gap-4 border-b px-5 py-4 last:border-b-0">
      <div className="min-w-0 max-w-[56ch]">
        <h2 className="text-sm font-bold">{title}</h2>
        <div className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{children}</div>
      </div>
      {action && <div className="flex flex-wrap gap-2">{action}</div>}
    </section>
  );
}

/** Asks for the master password, then runs something that needs it. */
function WithPassword({ title, children, submit, onClose, run }: { title: string; children?: ReactNode; submit: string; onClose: () => void; run: (password: string) => Promise<unknown> }) {
  const job = useJob();
  const [password, setPassword] = useState("");
  return (
    <Modal title={title} onClose={onClose}>
      <Form submit={submit} busy={job.busy} error={job.error} onCancel={onClose} onSubmit={async () => (await job.run(() => run(password))) && onClose()}>
        {children && <div className="text-sm leading-relaxed">{children}</div>}
        <SecretField label="Master password" mono={false} autoFocus required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </Form>
    </Modal>
  );
}

function ChangeMaster({ onClose }: { onClose: () => void }) {
  const vault = useVault();
  const job = useJob();
  const [f, setF] = useState({ current: "", next: "", again: "" });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <Modal title="Change master password" onClose={onClose}>
      <Form
        submit="Change" busy={job.busy} error={job.error} onCancel={onClose}
        onSubmit={async () => {
          const ok = await job.run(async () => {
            const problem = newPasswordProblem(f.next, f.again);
            if (problem) throw new Error(problem);
            await vault.changePassword(f.current, f.next);
          });
          if (!ok) return;
          toast.success("Master password changed. Your recovery key still works.");
          onClose();
        }}
      >
        <SecretField label="Current master password" mono={false} autoFocus required autoComplete="current-password" value={f.current} onChange={set("current")} />
        <SecretField label="New master password" mono={false} required autoComplete="new-password" value={f.next} onChange={set("next")} />
        <SecretField label="Type it again" mono={false} required autoComplete="new-password" value={f.again} onChange={set("again")} />
      </Form>
    </Modal>
  );
}

function ChangeLogin({ onClose }: { onClose: () => void }) {
  const job = useJob();
  const [next, setNext] = useState("");
  return (
    <Modal title="Change sign-in password" note="This is the password for your account, not your master password." onClose={onClose}>
      <Form
        submit="Change" busy={job.busy} error={job.error} onCancel={onClose}
        onSubmit={async () => {
          const ok = await job.run(async () => {
            const { error } = await supabase.auth.updateUser({ password: next });
            if (error) throw error;
          });
          if (!ok) return;
          toast.success("Sign-in password changed.");
          onClose();
        }}
      >
        <SecretField label="New password" mono={false} autoFocus required minLength={8} autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
      </Form>
    </Modal>
  );
}

function Account({ onSignOut }: { onSignOut: () => void }) {
  const { user } = useAuth();
  const vault = useVault();
  const [doing, setDoing] = useState<"login" | "erase" | "close" | null>(null);
  const email = user?.identities?.some((i) => i.provider === "email");
  const [typed, setTyped] = useState("");
  return (
    <>
      <div className="border">
        <Row title={user?.user_metadata?.full_name || user?.user_metadata?.name || "Signed in"} action={<Button tone="line" onClick={onSignOut}>Sign out</Button>}>{user?.email}</Row>
        {email && <Row title="Sign-in password" action={<Button tone="line" onClick={() => setDoing("login")}>Change</Button>}>Used to sign in to your account. It cannot open your vault.</Row>}
        <Row title="Empty the vault" action={<Button tone="danger" onClick={() => setDoing("erase")}>Empty vault</Button>}>Deletes every item and file, and your master password. Your account stays.</Row>
        <Row title="Close the account" action={<Button tone="danger" onClick={() => setDoing("close")}>Close account</Button>}>Deletes your vault and your account for good.</Row>
      </div>
      <MailRow />
      {doing === "login" && <ChangeLogin onClose={() => setDoing(null)} />}
      {(doing === "erase" || doing === "close") && (
        <WithPassword
          title={doing === "erase" ? "Empty the vault?" : "Close the account?"} submit={doing === "erase" ? "Delete everything" : "Close my account"} onClose={() => (setDoing(null), setTyped(""))}
          run={async (password) => {
            if (typed !== "DELETE") throw new Error("Type DELETE in capital letters to confirm.");
            await vault.confirmPassword(password);
            await api("/api/account", { method: "DELETE", body: JSON.stringify({ scope: doing === "erase" ? "vault" : "account" }) });
            forgetPasskey(vault.userId);
            if (doing === "close") return onSignOut();
            vault.lock();
            await vault.check();
          }}
        >
          <p className="mb-4">This deletes {vault.items.filter((i) => i.kind !== "prefs").length} items and all your files. There is no copy to bring back.</p>
          <Field label="Type DELETE to confirm" required value={typed} onChange={(e) => setTyped(e.target.value)} />
        </WithPassword>
      )}
    </>
  );
}

function TwoStep() {
  const [factor, setFactor] = useState<{ id: string } | null>(null);
  const [setup, setSetup] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [off, setOff] = useState(false);
  const [code, setCode] = useState("");
  const job = useJob();
  const load = useCallback(async () => {
    const { data } = await supabase.auth.mfa.listFactors();
    setFactor(data?.totp[0] ?? null);
  }, []);
  useEffect(() => void load(), [load]);
  const start = () =>
    void job.run(async () => {
      // A set-up that was abandoned halfway would block a new one
      const { data: old } = await supabase.auth.mfa.listFactors();
      for (const f of old?.all ?? []) if (f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
      const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", issuer: "Kryptes" });
      if (error) throw error;
      setCode("");
      setSetup({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
    }).then((ok) => !ok && toast.error("Two-step sign-in could not be started. Try again."));
  return (
    <>
      <Row title="Two-step sign-in" action={factor ? <Button tone="line" onClick={() => setOff(true)}>Turn off</Button> : <Button tone="line" busy={job.busy && !setup} onClick={start}>Set up</Button>}>
        {factor ? "On. Signing in also asks for a code from your authenticator app." : "Ask for a code from an authenticator app when signing in to this account."}
      </Row>
      {setup && (
        <Modal title="Set up two-step sign-in" onClose={() => setSetup(null)}>
          <Form
            submit="Turn on" busy={job.busy} error={job.error} onCancel={() => setSetup(null)}
            onSubmit={async () => {
              const ok = await job.run(async () => {
                const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: setup.id, code });
                if (error) throw new Error("That code is not right. Wait for the next one and try again.");
              });
              if (!ok) return;
              setSetup(null);
              toast.success("Two-step sign-in is on.");
              void load();
            }}
          >
            <p className="text-sm leading-relaxed">Scan this with an authenticator app on your phone. Do not keep this code only inside Kryptes, because you need it to get in.</p>
            <img src={setup.qr} alt="QR code for your authenticator app" className="mx-auto h-44 w-44 bg-white" />
            <p className="mono select-all break-all text-center text-xs">{setup.secret}</p>
            <Field label="Code from the app" required inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
          </Form>
        </Modal>
      )}
      {off && factor && (
        <Confirm
          title="Turn off two-step sign-in?" action="Turn off" onClose={() => setOff(false)}
          onConfirm={async () => {
            const { error } = await supabase.auth.mfa.unenroll({ factorId: factor.id });
            if (error) throw error;
            await load();
          }}
        >
          Your account will be protected by its password alone. Your vault still needs your master password.
        </Confirm>
      )}
    </>
  );
}

const label = (i: Item): Shared | null => {
  const f = (o: Record<string, string>) => Object.entries(o).filter(([, v]) => v).map(([l, value]) => ({ label: l, value }));
  if (i.kind === "password") return { title: i.data.title, fields: f({ Website: i.data.url, Username: i.data.username, Password: i.data.password }) };
  if (i.kind === "secret") return { title: i.data.title, fields: f({ Note: i.data.body }) };
  if (i.kind === "card") return { title: `${i.data.bank} card ${i.data.number.slice(-4)}`, fields: f({ "Card number": i.data.number, "Name on card": i.data.holder, Expiry: i.data.expiry }) };
  if (i.kind === "bank") return { title: `${i.data.bank} account ${i.data.number.slice(-4)}`, fields: f({ "Account number": i.data.number, IFSC: i.data.ifsc }) };
  if (i.kind === "record") return { title: i.data.name, fields: recordFields(i.data) };
  return null;
};

/** Developer access used to upload the whole vault behind a six-digit code. Now you choose the items, and they go in a one-time link. */
function HelpLink({ onClose }: { onClose: () => void }) {
  const { items, userId } = useVault();
  const job = useJob();
  const [on, setOn] = useState<Set<string>>(new Set());
  const [url, setUrl] = useState("");
  const list = items.flatMap((i) => {
    const s = label(i);
    return s ? [{ id: i.id, ...s }] : [];
  });
  return (
    <Modal title="Give someone temporary access" onClose={onClose}>
      {url ? <LinkReady url={url} onClose={onClose} /> : (
        <Form
          submit="Create one-time link" busy={job.busy} error={job.error} onCancel={onClose}
          onSubmit={() =>
            void job.run(async () => {
              const chosen = list.filter((l) => on.has(l.id));
              if (!chosen.length) throw new Error("Choose at least one item.");
              setUrl(await createLink(chosen.map(({ title, fields }) => ({ title, fields })), 24));
              void logAction(userId, "share");
            })
          }
        >
          <p className="text-sm leading-relaxed text-muted-foreground">Choose what a developer or helper may see. They can open the link once, within a day. Nothing else in your vault is shared.</p>
          <ul className="max-h-72 divide-y overflow-auto border">
            {list.map((l) => (
              <li key={l.id}>
                <label className="flex items-center gap-2.5 px-3 py-2 text-sm">
                  <input type="checkbox" checked={on.has(l.id)} onChange={() => setOn((s) => new Set(s.has(l.id) ? [...s].filter((x) => x !== l.id) : [...s, l.id]))} className="h-[18px] w-[18px] accent-[hsl(var(--tint))]" />
                  <span className="truncate">{l.title}</span>
                </label>
              </li>
            ))}
            {!list.length && <li className="p-3 text-sm text-muted-foreground">There is nothing to share yet.</li>}
          </ul>
        </Form>
      )}
    </Modal>
  );
}

type OpenLink = { id: string; expires_at: string; created_at: string };

function Security() {
  const vault = useVault();
  const { user } = useAuth();
  const [doing, setDoing] = useState<"master" | "recovery" | "passkey" | "help" | null>(null);
  const [recovery, setRecovery] = useState("");
  const [possible, setPossible] = useState(false);
  const [hasPasskey, setHasPasskey] = useState(() => savedPasskey(vault.userId));
  const [links, setLinks] = useState<OpenLink[]>([]);
  const loadLinks = useCallback(async () => {
    const { data } = await supabase.from("shared_secrets").select("id, expires_at, created_at").gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false });
    setLinks(data ?? []);
  }, []);
  useEffect(() => void passkeysPossible().then(setPossible), []);
  useEffect(() => void loadLinks(), [loadLinks]);
  const close = () => setDoing(null);

  return (
    <>
      <div className="border">
        <Row title="Master password" action={<Button tone="line" onClick={() => setDoing("master")}>Change</Button>}>Encrypts everything in your vault. Only you know it.</Row>
        <Row title="Recovery key" action={<Button tone="line" onClick={() => setDoing("recovery")}>Make a new one</Button>}>Opens your vault if you forget the master password. A new key replaces the old one.</Row>
        <Row
          title="Lock after"
          action={<Pick label="Lock after" hideLabel className="w-44" value={String(vault.autoLock)} onChange={(e) => vault.setAutoLock(+e.target.value)} options={LOCK_CHOICES.map((m) => [String(m), m === 0 ? "Only when closed" : m === 60 ? "1 hour" : `${m} minute${m > 1 ? "s" : ""}`] as [string, string])} />}
        >
          Locks the vault on this device when you stop using it.
        </Row>
        <Row
          title="Unlock with this device"
          action={
            hasPasskey ? <Button tone="line" onClick={() => (forgetPasskey(vault.userId), setHasPasskey(false))}>Remove</Button>
              : <Button tone="line" disabled={!possible} onClick={() => setDoing("passkey")}>Set up</Button>
          }
        >
          {hasPasskey || possible ? "Use your fingerprint, face or device PIN instead of typing the master password here." : "This browser or device has no fingerprint, face or PIN unlock that Kryptes can use."}
        </Row>
        <TwoStep />
        <Row title="Temporary access for a developer or helper" action={<Button tone="line" onClick={() => setDoing("help")}>Create link</Button>}>Share chosen items through a link that opens once.</Row>
      </div>

      <h2 className="mb-3 mt-8 font-bold">Links nobody has opened yet</h2>
      {links.length ? (
        <ul className="divide-y border">
          {links.map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-4 px-5 py-2 text-sm">
              <span>Made {new Date(l.created_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}, expires {new Date(l.expires_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</span>
              <Button
                tone="line"
                onClick={async () => {
                  const { error } = await supabase.from("shared_secrets").delete().eq("id", l.id);
                  if (error) toast.error("The link could not be cancelled. Try again.");
                  else toast.success("Link cancelled.");
                  await loadLinks();
                }}
              >
                Cancel link
              </Button>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted-foreground">None.</p>}

      {doing === "master" && <ChangeMaster onClose={close} />}
      {doing === "help" && <HelpLink onClose={() => (close(), void loadLinks())} />}
      {doing === "passkey" && (
        <WithPassword title="Unlock with this device" submit="Set up" onClose={close} run={async (p) => (await vault.addPasskey(p, user?.email ?? "Kryptes"), setHasPasskey(true), toast.success("Done. You can unlock with this device next time."))}>
          Confirm your master password. Your device will then ask for your fingerprint, face or PIN.
        </WithPassword>
      )}
      {doing === "recovery" && (
        <WithPassword title="Make a new recovery key" submit="Continue" onClose={close} run={async (p) => setRecovery(await vault.replaceRecovery(p))}>Your old recovery key stops working right away.</WithPassword>
      )}
      {recovery && (
        <Modal title="Your new recovery key" onClose={() => setRecovery("")}>
          <RecoverySheet recovery={recovery} action="Done" onDone={() => setRecovery("")} />
        </Modal>
      )}
    </>
  );
}

function NameList({ title, note, names, fixed, count, onSave }: { title: string; note: string; names: string[]; fixed: string; count: (n: string) => number; onSave: (from: string | null, to: string | null) => Promise<unknown> }) {
  const [doing, setDoing] = useState<{ act: "add" } | { act: "rename" | "remove"; name: string } | null>(null);
  const [text, setText] = useState("");
  const job = useJob();
  return (
    <section className="border">
      <div className="flex items-center justify-between gap-4 border-b px-5 py-3">
        <div><h2 className="font-bold">{title}</h2><p className="text-sm text-muted-foreground">{note}</p></div>
        <Button tone="line" onClick={() => (setText(""), setDoing({ act: "add" }))}>Add</Button>
      </div>
      <ul className="divide-y">
        {names.map((n) => (
          <li key={n} className="flex min-h-11 items-center gap-3 px-5 text-sm">
            <span className="min-w-0 flex-1 truncate">{n}</span>
            <span className="tabular-nums text-muted-foreground">{count(n)}</span>
            {n !== fixed && (
              <span className="-mr-2 flex">
                <IconButton label={`Rename ${n}`} onClick={() => (setText(n), setDoing({ act: "rename", name: n }))}><Pencil className="h-4 w-4" /></IconButton>
                <IconButton label={`Remove ${n}`} onClick={() => setDoing({ act: "remove", name: n })}><Trash2 className="h-4 w-4" /></IconButton>
              </span>
            )}
          </li>
        ))}
      </ul>
      {doing?.act === "remove" && (
        <Confirm title={`Remove ${doing.name}?`} action="Remove" onClose={() => setDoing(null)} onConfirm={() => onSave(doing.name, null)}>
          {count(doing.name) ? `Its ${count(doing.name)} items move to ${fixed}.` : "Nothing is in it."}
        </Confirm>
      )}
      {(doing?.act === "add" || doing?.act === "rename") && (
        <Modal title={doing.act === "add" ? "Add" : `Rename ${doing.name}`} onClose={() => setDoing(null)}>
          <Form
            submit="Save" busy={job.busy} error={job.error} onCancel={() => setDoing(null)}
            onSubmit={async () => {
              const ok = await job.run(async () => {
                const clean = text.trim();
                const from = doing.act === "rename" ? doing.name : null;
                if (names.some((n) => n !== from && n.toLowerCase() === clean.toLowerCase())) throw new Error("That name is already used.");
                await onSave(from, clean);
              });
              if (ok) setDoing(null);
            }}
          >
            <Field label="Name" required autoFocus maxLength={60} value={text} onChange={(e) => setText(e.target.value)} />
          </Form>
        </Modal>
      )}
    </section>
  );
}

function Categories() {
  const vault = useVault();
  const passwords = ofKind(vault.items, "password");
  const docs = ofKind(vault.items, "zk_document");
  /** Moves the items first, so a failure halfway never leaves one pointing at a name that is gone. */
  const change = (key: "categories" | "folders", fixed: string) => async (from: string | null, to: string | null) => {
    if (from) {
      const next = to ?? fixed;
      for (const p of key === "categories" ? passwords.filter((x) => x.data.category === from) : []) await vault.update(p, { ...p.data, category: next });
      for (const d of key === "folders" ? docs.filter((x) => x.data.folder === from) : []) await vault.update(d, { ...d.data, folder: next });
    }
    const list = vault.prefs[key];
    await vault.setPrefs({ [key]: from ? list.flatMap((n) => (n === from ? (to ? [to] : []) : [n])) : [...list, to!] });
  };
  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <NameList title="Password categories" note="Used to group your passwords." names={vault.prefs.categories} fixed="Other" count={(n) => passwords.filter((p) => p.data.category === n).length} onSave={change("categories", "Other")} />
      <NameList title="Document folders" note="Used to group your files." names={vault.prefs.folders} fixed="General" count={(n) => docs.filter((d) => d.data.folder === n).length} onSave={change("folders", "General")} />
    </div>
  );
}

const today = () => new Date().toISOString().slice(0, 10);

function Restore({ file, onClose }: { file: File; onClose: () => void }) {
  const vault = useVault();
  const job = useJob();
  const [password, setPassword] = useState("");
  return (
    <Modal title="Restore a backup" note={file.name} onClose={onClose}>
      <Form
        submit="Restore" busy={job.busy} error={job.error} onCancel={onClose}
        onSubmit={async () => {
          const ok = await job.run(async () => {
            const entries = await readBackup(await file.text(), password);
            const have = new Set(vault.items.map((i) => i.kind + JSON.stringify(i.data)));
            const fresh = entries.filter((e) => e.kind !== "prefs" && !have.has(e.kind + JSON.stringify(e.data)));
            for (const kind of new Set(fresh.map((e) => e.kind))) await vault.add(kind as "password", ...(fresh.filter((e) => e.kind === kind).map((e) => e.data) as Item<"password">["data"][]));
            const prefs = entries.find((e) => e.kind === "prefs")?.data as Item<"prefs">["data"] | undefined;
            if (prefs)
              await vault.setPrefs({
                folders: [...new Set([...vault.prefs.folders, ...prefs.folders])],
                categories: [...new Set([...vault.prefs.categories, ...prefs.categories])],
                rules: { ...prefs.rules, ...vault.prefs.rules },
                ignored: [...vault.prefs.ignored, ...(prefs.ignored ?? [])],
              });
            const skipped = entries.filter((e) => e.kind !== "prefs").length - fresh.length;
            toast.success(`${fresh.length} items restored.${skipped ? ` ${skipped} were already in your vault.` : ""}`);
          });
          if (ok) onClose();
        }}
      >
        <SecretField label="Backup password" mono={false} autoFocus required value={password} onChange={(e) => setPassword(e.target.value)} hint="The password you chose when you made this backup." />
      </Form>
    </Modal>
  );
}

function MakeBackup({ onClose }: { onClose: () => void }) {
  const vault = useVault();
  const job = useJob();
  const [f, setF] = useState({ password: "", again: "" });
  return (
    <Modal title="Download an encrypted backup" onClose={onClose}>
      <Form
        submit="Download" busy={job.busy} error={job.error} onCancel={onClose}
        onSubmit={async () => {
          const ok = await job.run(async () => {
            const problem = newPasswordProblem(f.password, f.again);
            if (problem) throw new Error(problem);
            save(await makeBackup(vault.items, f.password), `kryptes-backup-${today()}.json`);
            void logAction(vault.userId, "export");
          });
          if (ok) onClose();
        }}
      >
        <p className="text-sm leading-relaxed text-muted-foreground">Holds your passwords, notes, cards, bank accounts, 2FA codes and statements. Documents are not included, so download those separately.</p>
        <SecretField label="Password for this backup" mono={false} autoFocus required autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} hint="You need it to restore the file. It can be your master password." />
        <SecretField label="Type it again" mono={false} required autoComplete="new-password" value={f.again} onChange={(e) => setF({ ...f, again: e.target.value })} />
      </Form>
    </Modal>
  );
}

function Data() {
  const vault = useVault();
  const [doing, setDoing] = useState<"backup" | "csv" | "old" | "discard" | null>(null);
  const [restore, setRestore] = useState<File | null>(null);
  const [found, setFound] = useState<ReturnType<typeof readPasswordCsv> | null>(null);
  const passwords = ofKind(vault.items, "password");
  const job = useJob();
  const old = vault.stuck.filter(vault.lockedByOldPassword).length;

  const choose = async () => {
    const [file] = await openFile(".csv,.json,text/csv,application/json");
    if (!file) return;
    if (/\.json$/i.test(file.name)) return setRestore(file);
    const ok = await job.run(async () => {
      const read = readPasswordCsv(await file.text());
      const have = new Set(passwords.map((p) => `${p.data.url}|${p.data.username}|${p.data.password}`));
      const codes = new Set(ofKind(vault.items, "totp").map((c) => c.data.secret));
      setFound({ passwords: read.passwords.filter((p) => !have.has(`${p.url}|${p.username}|${p.password}`)), codes: read.codes.filter((c) => !codes.has(c.secret)) });
    });
    if (!ok) setFound(null);
  };

  return (
    <>
      <div className="border">
        <Row title="Bring in passwords or a backup" action={<Button tone="line" busy={job.busy && !found} onClick={() => void choose()}>Choose a file</Button>}>
          A CSV exported from Chrome, Edge, Firefox, Safari, Bitwarden, 1Password, LastPass or others, or a Kryptes backup.
          {job.error && !found && <p role="alert" className="mt-2 font-medium text-red-800">{job.error}</p>}
        </Row>
        <Row title="Encrypted backup" action={<Button tone="line" onClick={() => setDoing("backup")}>Download</Button>}>One file with everything except documents. It needs a password to open.</Row>
        <Row title="Passwords as plain CSV" action={<Button tone="line" disabled={!passwords.length} onClick={() => setDoing("csv")}>Export</Button>}>For moving to another password manager. Anyone who opens the file can read it.</Row>
      </div>

      {vault.stuck.length > 0 && (
        <>
          <h2 className="mb-3 mt-8 font-bold">Items that could not be opened</h2>
          <div className="border">
            {old > 0 && <Row title={`${old} saved with an older master password`} action={<Button tone="line" onClick={() => setDoing("old")}>Type the old password</Button>}>They open with the master password you used when you saved them.</Row>}
            {vault.stuck.length > old && (
              <Row title={`${vault.stuck.length - old} from an earlier version`}>
                Cards and bank accounts move over by themselves once the Kryptes server is reachable. Documents saved before this update can only be opened in the browser tab that uploaded them, because that version never stored their key.
              </Row>
            )}
            <Row title="Remove all of these" action={<Button tone="danger" onClick={() => setDoing("discard")}>Remove</Button>}>Only do this if you no longer need them.</Row>
          </div>
        </>
      )}

      {restore && <Restore file={restore} onClose={() => setRestore(null)} />}
      {doing === "backup" && <MakeBackup onClose={() => setDoing(null)} />}
      {doing === "csv" && (
        <WithPassword
          title="Export passwords as plain text" submit="Export" onClose={() => setDoing(null)}
          run={async (p) => {
            await vault.confirmPassword(p);
            save(passwordCsv(passwords), `kryptes-passwords-${today()}.csv`);
            void logAction(vault.userId, "export", "password");
          }}
        >
          The file is not encrypted. Delete it as soon as you have imported it elsewhere.
        </WithPassword>
      )}
      {doing === "old" && (
        <WithPassword
          title="Open older items" submit="Open" onClose={() => setDoing(null)}
          run={async (p) => {
            const n = await vault.openOldItems(p);
            if (!n) throw new Error("That password does not open any of them.");
            toast.success(`${n} items moved into your vault.`);
          }}
        >
          Type the master password you used before.
        </WithPassword>
      )}
      {doing === "discard" && (
        <Confirm
          title={`Remove ${vault.stuck.length} items?`} action="Remove" onClose={() => setDoing(null)}
          onConfirm={async () => {
            for (const r of vault.stuck) {
              if (r.item_type === "zk_document") await removeObject(String(r.metadata?.objectKey ?? r.ciphertext));
              await vault.remove(r.id, r.item_type as Kind);
            }
          }}
        >
          They cannot be opened now, and this deletes them for good.
        </Confirm>
      )}
      {found && (
        <Modal title="Import passwords" onClose={() => setFound(null)}>
          <Form
            submit={found.passwords.length + found.codes.length ? "Import" : "Close"} busy={job.busy} error={job.error} onCancel={() => setFound(null)}
            onSubmit={async () => {
              const ok = await job.run(async () => {
                if (found.passwords.length) await vault.add("password", ...found.passwords);
                if (found.codes.length) await vault.add("totp", ...found.codes);
              });
              if (!ok) return;
              if (found.passwords.length) toast.success(`${found.passwords.length} passwords imported. Delete the CSV file now.`);
              setFound(null);
            }}
          >
            <p className="text-sm">{found.passwords.length} new passwords{found.codes.length ? ` and ${found.codes.length} 2FA codes` : ""} found. Ones you already have are left out.</p>
          </Form>
        </Modal>
      )}
    </>
  );
}

type Tab = "account" | "security" | "categories" | "data";
export default function Settings({ onSignOut }: { onSignOut: () => void }) {
  const [tab, setTab] = useState<Tab>("security");
  return (
    <>
      <Head title="Settings" />
      <Tabs label="Settings" value={tab} onChange={setTab} options={[["security", "Security"], ["account", "Account"], ["categories", "Categories"], ["data", "Your data"]]} />
      {tab === "account" ? <Account onSignOut={onSignOut} /> : tab === "security" ? <Security /> : tab === "categories" ? <Categories /> : <Data />}
    </>
  );
}
