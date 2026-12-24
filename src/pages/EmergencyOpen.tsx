/** Where a printed emergency sheet is used. No account is needed, only the key on the sheet. */
import { useEffect, useState } from "react";
import { Download, Eye } from "lucide-react";
import { Link } from "react-router-dom";
import { Sheet } from "@/features/auth/AuthPage";
import { emergencyToken, openFile, readRecoveryKey } from "@/features/vault/lib/crypto";
import { writeCsv } from "@/features/vault/lib/csv";
import { askToOpen, openVault, SCOPES, sheetFile, type SheetState, sheetStatus, show, showTime } from "@/features/vault/lib/emergency";
import type { Item, Kind } from "@/features/vault/lib/items";
import { otpCode, type OtpEntry } from "@/features/vault/lib/totp";
import { save } from "@/features/vault/lib/transfer";
import { Button, Field, Form, Line, Problem, useJob } from "@/features/vault/ui";
import { Preview } from "@/features/vault/views/Documents";

const GROUPS: [Kind, string][] = [
  ["record", "Policies, loans, savings and more"], ["bank", "Bank accounts"], ["card", "Cards"], ["zk_document", "Documents"],
  ["password", "Passwords"], ["secret", "Notes"], ["totp", "2FA codes"], ["statement", "Bank statements"],
];

function Code({ entry }: { entry: OtpEntry }) {
  const [code, setCode] = useState("");
  useEffect(() => {
    const tick = () => void otpCode(entry, Date.now()).then(setCode, () => setCode("Not available"));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [entry]);
  return <Line label="Code right now" value={code} />;
}

function Entry({ item, onView, fetchFile, docs }: { item: Item; docs: Item<"zk_document">[]; onView: (d: Item<"zk_document">) => void; fetchFile: (key: string) => Promise<ArrayBuffer> }) {
  const job = useJob();
  const s = show(item);
  const doc = item.kind === "zk_document" ? item : item.kind === "record" ? docs.find((d) => d.id === item.data.documentId) : undefined;
  const download = (d: Item<"zk_document">) =>
    void job.run(async () => save(await openFile(await fetchFile(d.data.objectKey), d.data.fileKey, d.data.mime), d.data.name));
  return (
    <li className="min-w-0 border p-4">
      <h3 className="mb-1 break-words font-bold">{s.title}</h3>
      {s.fields.map((f) =>
        f.value.length > 34 && !f.secret
          ? <div key={f.label} className="py-1"><div className="text-xs text-muted-foreground">{f.label}</div><div className="break-words text-sm">{f.value}</div></div>
          : <Line key={f.label} label={f.label} value={f.value} secret={f.secret} />,
      )}
      {item.kind === "totp" && <Code entry={item.data} />}
      {s.notes && <p className="mt-2 whitespace-pre-wrap break-words border-t pt-2 text-sm">{s.notes}</p>}
      {doc && (
        <div className="mt-2 flex flex-wrap gap-2">
          <Button tone="line" aria-label={`View ${doc.data.name}`} className="max-w-full" onClick={() => onView(doc)}><Eye className="h-4 w-4 shrink-0" /> <span className="truncate">{item.kind === "record" ? doc.data.name : "View"}</span></Button>
          <Button tone="line" aria-label={`Download ${doc.data.name}`} busy={job.busy} onClick={() => download(doc)}><Download className="h-4 w-4" /> Download</Button>
        </div>
      )}
      {item.kind === "statement" && (
        <Button
          tone="line" className="mt-2" aria-label={`Download ${item.data.name}`}
          onClick={() => save(writeCsv([["Date", "Description", "Amount", "Category"], ...item.data.txns.map((t) => [t.date, t.text, (t.amount / 100).toFixed(2), t.category])]), `${item.data.name.replace(/\.\w+$/, "")}.csv`)}
        >
          <Download className="h-4 w-4" /> Download {item.data.txns.length} transactions
        </Button>
      )}
      <Problem>{job.error}</Problem>
    </li>
  );
}

function Reader({ items, missed, token, onClose }: { items: Item[]; missed: number; token: string; onClose: () => void }) {
  const [view, setView] = useState<Item<"zk_document"> | null>(null);
  const docs = items.filter((i) => i.kind === "zk_document") as Item<"zk_document">[];
  const fetchFile = (key: string) => sheetFile(token, key);
  return (
    <div className="kl min-h-dvh">
      <header data-sheet="orange" className="grid-paper border-b px-4 py-8 sm:px-8">
        <div className="mx-auto flex max-w-5xl flex-wrap items-end justify-between gap-4">
          <div>
            <span className="text-lg font-extrabold [font-stretch:115%]">Kryptes</span>
            <h1 className="mt-3 text-[1.75rem] font-extrabold leading-tight [font-stretch:112%]">What they saved for you</h1>
            <p className="mt-1 max-w-[60ch] text-sm">Unlocked on this device only. You can look and download, but not change anything. Close this page when you are done.</p>
          </div>
          <Button tone="line" onClick={onClose}>Close the vault</Button>
        </div>
      </header>
      <main data-sheet="white" className="px-4 py-8 sm:px-8">
        <div className="mx-auto grid max-w-5xl gap-8">
          {missed > 0 && <Problem>{missed} {missed === 1 ? "item is" : "items are"} in an older format and could not be opened with this sheet.</Problem>}
          {GROUPS.map(([kind, label]) => {
            const list = items.filter((i) => i.kind === kind);
            return list.length > 0 && (
              <section key={kind}>
                <h2 className="mb-3 text-lg font-bold">{label} <span className="ml-1 font-normal text-muted-foreground">{list.length}</span></h2>
                <ul className="grid items-start gap-4 md:grid-cols-2">{list.map((i) => <Entry key={i.id} item={i} docs={docs} onView={setView} fetchFile={fetchFile} />)}</ul>
              </section>
            );
          })}
          {!items.length && !missed && <p className="text-muted-foreground">There is nothing in the part of the vault this sheet opens.</p>}
        </div>
      </main>
      {view && <Preview doc={view} onClose={() => setView(null)} fetchFile={fetchFile} />}
    </div>
  );
}

export default function EmergencyOpen() {
  const job = useJob();
  const [typed, setTyped] = useState("");
  const [token, setToken] = useState("");
  const [now, setNow] = useState<SheetState | null>(null);
  const [vault, setVault] = useState<Awaited<ReturnType<typeof openVault>> | null>(null);
  const reset = () => (setVault(null), setNow(null), setToken(""), setTyped(""));

  if (vault) return <Reader {...vault} token={token} onClose={reset} />;

  const check = () =>
    void job.run(async () => {
      if (!readRecoveryKey(typed)) throw new Error("The key has eight groups of four letters and numbers. Check that you typed all of them.");
      const t = await emergencyToken(typed);
      setNow(await sheetStatus(t));
      setToken(t);
    });

  return (
    <Sheet>
      <h1 className="text-xl font-bold [font-stretch:108%]">
        {!now ? "Open a vault with an emergency sheet" : { ready: "This sheet is valid", waiting: "The wait has started", stopped: "The owner stopped this", open: "The wait is over" }[now.state]}
      </h1>
      <div className="mt-3 grid gap-4 text-sm leading-relaxed">
        {!now && (
          <Form submit="Continue" busy={job.busy} error={job.error} onSubmit={check}>
            <p className="text-muted-foreground">Someone gave you a printed Kryptes sheet. Type the key on it. Nothing starts until you confirm on the next screen.</p>
            <Field label="Key on the sheet" className="[&_input]:mono" required autoFocus autoCapitalize="characters" spellCheck={false} value={typed} onChange={(e) => setTyped(e.target.value)} hint="Eight groups of four letters and numbers. Capitals and dashes do not matter." />
          </Form>
        )}
        {now?.state === "ready" && (
          <>
            <p>If you go on, the owner gets an email and has {now.waitDays} days to stop it. After that, come back with this sheet to see: {SCOPES[now.scope].charAt(0).toLowerCase() + SCOPES[now.scope].slice(1)}.</p>
            <p>If the owner is well, ask them instead.</p>
            <Problem>{job.error}</Problem>
            <Button busy={job.busy} onClick={() => void job.run(async () => setNow(await askToOpen(token)))}>Start the {now.waitDays}-day wait</Button>
          </>
        )}
        {now?.state === "waiting" && <p>The owner has been told by email. If they do not stop it, the vault opens on <b>{showTime(now.at!)}</b>. Come back to this page then, with the sheet.</p>}
        {now?.state === "stopped" && <p>The owner of this vault said no. Speak to them if you can. If you still need it, this sheet can be used again after <b>{showTime(now.at!)}</b>.</p>}
        {now?.state === "open" && (
          <>
            <p>You can open the vault now. It is unlocked on this device only.</p>
            <Problem>{job.error}</Problem>
            <Button busy={job.busy} onClick={() => void job.run(async () => setVault(await openVault(typed, token)))}>Open the vault</Button>
          </>
        )}
        {now ? <button type="button" onClick={reset} className="justify-self-start text-muted-foreground underline underline-offset-4">Use a different key</button>
          : <Link to="/auth" className="justify-self-start text-muted-foreground underline underline-offset-4">I have a Kryptes account</Link>}
      </div>
    </Sheet>
  );
}
