import { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, Pencil, Plus, Search, Share2, Trash2, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { generatePassword, type PasswordOptions } from "../lib/crypto";
import { alsoUsedFor, has, healthOf, listed, type Problem, weaknessOf } from "../lib/health";
import { type Item, logAction, type NoteData, type PasswordData } from "../lib/items";
import { ShareModal } from "../Share";
import { Area, Button, Confirm, Empty, Field, Form, Head, IconButton, Line, Mark, Modal, Pick, SecretField, Tabs, useJob } from "../ui";
import { useItems, useVault } from "../VaultContext";
import { PasswordCheck, Warnings } from "./PasswordCheck";

/** Only web addresses become links, so a saved "javascript:" value can never run. */
export const webLink = (url: string) => {
  try {
    const u = new URL(/^[a-z][a-z\d+.-]*:/i.test(url) && !/^[\w.-]+:\d/.test(url) ? url : `https://${url}`);
    return /^https?:$/.test(u.protocol) ? u.href : null;
  } catch {
    return null;
  }
};

/** `onMake` gets every new password at once, so pressing Save without "Use this" also works. */
function Generator({ onUse, onMake }: { onUse: (password: string) => void; onMake?: (password: string) => void }) {
  const [o, setO] = useState<PasswordOptions>({ length: 20, upper: true, lower: true, digits: true, symbols: true });
  const [made, setMade] = useState(() => generatePassword(o));
  const change = (next: PasswordOptions) => {
    const password = generatePassword(next);
    setO(next);
    setMade(password);
    onMake?.(password);
  };
  const first = useRef(() => onMake?.(made));
  useEffect(() => first.current(), []);
  return (
    <div className="grid gap-3 border line-strong bg-accent p-3">
      <output className="mono min-h-6 break-all text-[13px] leading-6">{made}</output>
      <label className="flex items-center gap-3 text-sm">
        <span className="w-20">Length {o.length}</span>
        <input type="range" min={8} max={64} value={o.length} onChange={(e) => change({ ...o, length: +e.target.value })} className="flex-1 accent-[hsl(var(--tint))]" />
      </label>
      <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
        {(["upper", "lower", "digits", "symbols"] as const).map((k) => (
          <label key={k} className="flex items-center gap-1.5">
            <input type="checkbox" checked={o[k]} onChange={() => change({ ...o, [k]: !o[k] })} className="h-4 w-4 accent-[hsl(var(--tint))]" />
            {{ upper: "A–Z", lower: "a–z", digits: "0–9", symbols: "Symbols" }[k]}
          </label>
        ))}
      </div>
      <div className="flex gap-2">
        <Button tone="line" onClick={() => change(o)}>Make another</Button>
        <Button onClick={() => onUse(made)}>Use this</Button>
      </div>
    </div>
  );
}

const BLANK: PasswordData = { title: "", url: "", username: "", password: "", category: "Other", notes: "" };

function PasswordForm({ item, onClose }: { item?: Item<"password">; onClose: () => void }) {
  const vault = useVault();
  const job = useJob();
  const [d, setD] = useState(item?.data ?? BLANK);
  const [making, setMaking] = useState<"fill" | "ask" | null>(null);
  const others = useItems("password");
  const set = (k: keyof PasswordData) => (e: { target: { value: string } }) => setD({ ...d, [k]: e.target.value });
  const same = alsoUsedFor(d, others.filter((o) => o.id !== item?.id).map((o) => o.data));
  const hint = [weaknessOf(d), same.length ? `Also used for ${listed(same)}.` : ""].filter(Boolean).join(" ");
  return (
    <Modal title={item ? "Edit password" : "Add a password"} onClose={onClose} guard>
      <Form
        submit="Save" busy={job.busy} error={job.error} onCancel={onClose}
        onSubmit={async () => {
          // "It is fine" was said about the old password, not the new one
          const { fine, ...rest } = d;
          const data = fine && d.password === item?.data.password ? d : rest;
          if (await job.run(() => (item ? vault.update(item, data) : vault.add("password", data)), "Saved.")) onClose();
        }}
      >
        <Field label="Name" required autoFocus placeholder="Gmail" value={d.title} onChange={set("title")} />
        <Field label="Website" placeholder="accounts.google.com" inputMode="url" value={d.url} onChange={set("url")} />
        <Field label="Username or email" value={d.username} onChange={set("username")} />
        <div className="grid gap-2">
          <SecretField label="Password" required autoComplete="new-password" value={d.password} onChange={set("password")} />
          <p aria-live="polite" className="text-[13px] font-medium leading-snug empty:hidden">{hint}</p>
          {d.fine && hint && (
            <button type="button" onClick={() => setD(({ fine: _, ...rest }) => rest)} className="justify-self-start text-sm font-medium tint underline-offset-4 hover:underline">Warnings are off for this one. Turn them on</button>
          )}
          {making ? (
            <Generator onUse={(password) => (setD({ ...d, password }), setMaking(null))} onMake={making === "fill" ? (password) => setD((now) => ({ ...now, password })) : undefined} />
          ) : (
            <button type="button" onClick={() => setMaking(d.password ? "ask" : "fill")} className="inline-flex items-center gap-1.5 justify-self-start text-sm font-medium tint underline-offset-4 hover:underline">
              <Wand2 className="h-4 w-4" /> Generate a strong one
            </button>
          )}
        </div>
        <Pick label="Category" options={vault.prefs.categories} value={d.category} onChange={set("category")} />
        <Area label="Notes" value={d.notes} onChange={set("notes")} />
      </Form>
    </Modal>
  );
}

function NoteForm({ item, onClose }: { item?: Item<"secret">; onClose: () => void }) {
  const vault = useVault();
  const job = useJob();
  const [d, setD] = useState<NoteData>(item?.data ?? { title: "", body: "" });
  return (
    <Modal title={item ? "Edit note" : "Add a secure note"} onClose={onClose} guard>
      <Form
        submit="Save" busy={job.busy} error={job.error} onCancel={onClose}
        onSubmit={async () => {
          if (await job.run(() => (item ? vault.update(item, d) : vault.add("secret", d)), "Saved.")) onClose();
        }}
      >
        <Field label="Name" required autoFocus placeholder="Home Wi-Fi" value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} />
        <Area label="Note" required rows={7} value={d.body} onChange={(e) => setD({ ...d, body: e.target.value })} />
      </Form>
    </Modal>
  );
}

type Doing = { act: "edit" | "share" | "delete"; item: Item<"password"> | Item<"secret"> } | { act: "password" | "note" } | null;

export default function Passwords() {
  const vault = useVault();
  const passwords = useItems("password");
  const notes = useItems("secret");
  const [tab, setTab] = useState<"passwords" | "notes">("passwords");
  const [category, setCategory] = useState("All");
  const [query, setQuery] = useState("");
  const [doing, setDoing] = useState<Doing>(null);
  const [picked, setPicked] = useState<Problem | null>(null);
  const health = useMemo(() => healthOf(passwords, vault.prefs.leaks), [passwords, vault.prefs.leaks]);
  // Once the last one is fixed, the whole list comes back
  const problem = picked && [...health.values()].some((h) => has(h, picked)) ? picked : null;
  const close = () => setDoing(null);

  const q = query.trim().toLowerCase();
  const shown = useMemo(
    () =>
      passwords
        .filter(({ id, data: d }) => (!problem || has(health.get(id), problem)) && (category === "All" || d.category === category) && [d.title, d.url, d.username].some((v) => v.toLowerCase().includes(q)))
        .sort((a, b) => a.data.title.localeCompare(b.data.title)),
    [passwords, category, q, health, problem],
  );
  const shownNotes = notes.filter((n) => n.data.title.toLowerCase().includes(q));
  const used = useMemo(() => new Set(passwords.map((p) => p.data.category)), [passwords]);
  const log = (action: "reveal" | "copy", item: Item) => () => void logAction(vault.userId, action, item.kind, item.id);

  const fine = async (item: Item<"password">) => {
    try {
      await vault.update(item, { ...item.data, fine: true });
      toast.success(`No more warnings about ${item.data.title}. A leak will still show.`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const buttons = (item: Item<"password"> | Item<"secret">) => (
    <div className="-mr-2 flex">
      <IconButton label={`Share ${item.data.title}`} onClick={() => setDoing({ act: "share", item })}><Share2 className="h-4 w-4" /></IconButton>
      <IconButton label={`Edit ${item.data.title}`} onClick={() => setDoing({ act: "edit", item })}><Pencil className="h-4 w-4" /></IconButton>
      <IconButton label={`Delete ${item.data.title}`} onClick={() => setDoing({ act: "delete", item })}><Trash2 className="h-4 w-4" /></IconButton>
    </div>
  );
  const add = tab === "passwords"
    ? <Button onClick={() => setDoing({ act: "password" })}><Plus className="h-4 w-4" /> Add password</Button>
    : <Button onClick={() => setDoing({ act: "note" })}><Plus className="h-4 w-4" /> Add note</Button>;

  return (
    <>
      <Head title="Passwords" action={add}>Names, addresses, usernames and passwords are all encrypted before they leave this device.</Head>
      <Tabs label="Kind" value={tab} onChange={setTab} options={[["passwords", "Passwords", passwords.length], ["notes", "Secure notes", notes.length]]} />

      {tab === "passwords" && passwords.length > 0 && <PasswordCheck passwords={passwords} health={health} filter={problem} onFilter={setPicked} />}
      {(tab === "passwords" ? passwords.length : notes.length) > 0 && (
        <div className="mb-5 flex flex-wrap gap-3">
          <div className="relative min-w-52 flex-1">
            <Search aria-hidden className="absolute left-3 top-3.5 h-4 w-4 text-muted-foreground" />
            <input type="search" aria-label="Search" placeholder="Search" className="field !pl-9" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          {tab === "passwords" && (
            <Pick label="Category" hideLabel className="w-44" options={["All", ...vault.prefs.categories.filter((c) => used.has(c))]} value={category} onChange={(e) => setCategory(e.target.value)} />
          )}
        </div>
      )}

      {tab === "passwords" ? (
        !passwords.length ? (
          <Empty title="No passwords yet" action={add}>Add your first one here, or bring them all over from your browser or another app in Settings, under Your data.</Empty>
        ) : !shown.length ? (
          <Empty title="Nothing matches">Try another word or category.</Empty>
        ) : (
          <ul className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
            {shown.map((item) => {
              const link = webLink(item.data.url);
              return (
                <li key={item.id} className="min-w-0 border p-4">
                  <div className="mb-2 flex items-center gap-3">
                    <Mark name={item.data.title} />
                    <div className="min-w-0 flex-1">
                      <h2 className="truncate font-bold">{item.data.title}</h2>
                      <p className="truncate text-xs text-muted-foreground">
                        {item.data.url && link ? (
                          <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1 hover:underline">
                            <span className="truncate">{item.data.url.replace(/^https?:\/\//, "")}</span>
                            <ExternalLink aria-hidden className="h-3 w-3 shrink-0" />
                          </a>
                        ) : (
                          item.data.category
                        )}
                      </p>
                    </div>
                    {buttons(item)}
                  </div>
                  <Line label="Username" value={item.data.username} onCopy={log("copy", item)} />
                  <Line label="Password" secret value={item.data.password} onReveal={log("reveal", item)} onCopy={log("copy", item)} />
                  {health.has(item.id) && <Warnings health={health.get(item.id)!} title={item.data.title} onFine={() => void fine(item)} />}
                  {item.data.notes && <p className="mt-2 whitespace-pre-wrap break-words border-t pt-2 text-sm text-muted-foreground">{item.data.notes}</p>}
                </li>
              );
            })}
          </ul>
        )
      ) : !notes.length ? (
        <Empty title="No notes yet" action={add}>Keep recovery codes, Wi-Fi passwords and anything else that should stay private.</Empty>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {shownNotes.map((item) => (
            <li key={item.id} className="min-w-0 border p-4">
              <div className="mb-1 flex items-center justify-between gap-3">
                <h2 className="truncate font-bold">{item.data.title}</h2>
                {buttons(item)}
              </div>
              <Line label="Note" secret value={item.data.body} onReveal={log("reveal", item)} onCopy={log("copy", item)} />
            </li>
          ))}
        </ul>
      )}

      {doing?.act === "password" && <PasswordForm onClose={close} />}
      {doing?.act === "note" && <NoteForm onClose={close} />}
      {doing?.act === "edit" && (doing.item.kind === "password" ? <PasswordForm item={doing.item} onClose={close} /> : <NoteForm item={doing.item} onClose={close} />)}
      {doing?.act === "share" && (
        <ShareModal
          kind={doing.item.kind} itemId={doing.item.id} title={doing.item.data.title} onClose={close}
          fields={
            doing.item.kind === "password"
              ? [{ label: "Website", value: doing.item.data.url }, { label: "Username", value: doing.item.data.username }, { label: "Password", value: doing.item.data.password }]
              : [{ label: "Note", value: doing.item.data.body }]
          }
        />
      )}
      {doing?.act === "delete" && (
        <Confirm title={`Delete ${doing.item.data.title}?`} action="Delete" onClose={close} onConfirm={() => vault.remove(doing.item.id, doing.item.kind)}>
          This cannot be undone.
        </Confirm>
      )}
    </>
  );
}
