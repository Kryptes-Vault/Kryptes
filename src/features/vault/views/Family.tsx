import { useMemo, useState } from "react";
import { CalendarPlus, FileText, Pencil, Plus, Share2, Trash2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  type Alert, attention, calendar, datesOf, describe, findRecords, type Found, isSource, newFindings, recordFields, showDate, sourceOf, titleOf, TYPE_LIST, TYPES,
} from "../lib/family";
import { type Item, logAction, type RecordData, type RecordType } from "../lib/items";
import { save } from "../lib/transfer";
import { EmergencyPanel, PracticeDue } from "../Emergency";
import { ShareModal } from "../Share";
import { Area, Button, Confirm, Empty, Field, Form, Head, IconButton, Line, Modal, Pick, useJob } from "../ui";
import { useItems, useVault } from "../VaultContext";
import { BankForm, CardForm, NomineeFields } from "./Banking";
import { Preview } from "./Documents";

type Rec = Item<"record">;
const BLANK: RecordData = { type: "insurance", name: "", provider: "", number: "", holder: "", nominee: "", nomineeName: "", date: "", notice: 30, paper: "", contact: "", documentId: "", notes: "" };

const fromFinding = (f: Found): RecordData => ({ ...BLANK, type: f.type, name: titleOf(f), provider: f.provider, source: sourceOf(f) });

function RecordForm({ item, start, onClose }: { item?: Rec; start?: RecordData; onClose: () => void }) {
  const vault = useVault();
  const docs = useItems("zk_document");
  const job = useJob();
  const [d, setD] = useState<RecordData>(item?.data ?? start ?? BLANK);
  const set = (k: keyof RecordData) => (e: { target: { value: string } }) => setD({ ...d, [k]: e.target.value });
  const type = TYPES[d.type];
  return (
    <Modal title={item ? `Edit ${item.data.name}` : "Add to the family file"} note="Only the name is needed. Fill in the rest when you have the papers." onClose={onClose} guard>
      <Form
        submit="Save" busy={job.busy} error={job.error} onCancel={onClose}
        onSubmit={async () => {
          const data = { ...d, name: d.name.trim(), nominee: type.nominee ? d.nominee : "", nomineeName: type.nominee && d.nominee === "yes" ? d.nomineeName : "" } satisfies RecordData;
          const ok = await job.run(async () => {
            if (!data.name) throw new Error("Give it a name.");
            await (item ? vault.update(item, data) : vault.add("record", data));
          }, "Saved.");
          if (ok) onClose();
        }}
      >
        <Pick label="What is it?" options={TYPE_LIST.map((t) => [t, TYPES[t].label] as [string, string])} value={d.type} onChange={set("type")} />
        <Field label="Name" required autoFocus maxLength={120} placeholder="Papa's LIC policy" value={d.name} onChange={set("name")} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Company or office" value={d.provider} onChange={set("provider")} />
          <Field label="Number" placeholder="Policy, folio or loan number" value={d.number} onChange={set("number")} />
        </div>
        <Field label="In whose name" value={d.holder} onChange={set("holder")} />
        {type.nominee && <NomineeFields nominee={d.nominee} nomineeName={d.nomineeName} onChange={(n) => setD({ ...d, ...n })} />}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={type.date} type="date" min="1990-01-01" max="2099-12-31" value={d.date} onChange={set("date")} />
          <Pick label="Remind me" options={[["7", "7 days before"], ["30", "30 days before"], ["60", "60 days before"], ["90", "90 days before"]]} value={String(d.notice)} onChange={(e) => setD({ ...d, notice: Number(e.target.value) })} />
        </div>
        <Field label="Where are the original papers?" placeholder="Steel cupboard, blue folder" value={d.paper} onChange={set("paper")} />
        <Field label="Who to call" placeholder="Agent's name and number" value={d.contact} onChange={set("contact")} />
        {docs.length > 0 && (
          <Pick label="Document in Kryptes" options={[["", "None"], ...docs.map((x) => [x.id, x.data.name] as [string, string])]} value={docs.some((x) => x.id === d.documentId) ? d.documentId : ""} onChange={set("documentId")} />
        )}
        <Area label="Notes" value={d.notes} onChange={set("notes")} />
      </Form>
    </Modal>
  );
}

const TAG: Record<Alert["level"], [string, string]> = {
  expired: ["Date passed", "border-red-700 bg-red-50 text-red-800"],
  soon: ["Coming up", "line-strong bg-accent"],
  "no-nominee": ["No nominee", "line-strong bg-accent"],
  check: ["To check", "text-muted-foreground"],
};
const nameOf = (i: Alert["item"]) => (i.kind === "record" ? i.data.name : `${i.data.bank} ${i.data.number.slice(-4)}`);
const FEW = 5;

function Attention({ alerts, onOpen }: { alerts: Alert[]; onOpen: (i: Alert["item"]) => void }) {
  const [all, setAll] = useState(false);
  return (
    <section className="border" aria-labelledby="kl-attention">
      <h2 id="kl-attention" className="border-b px-4 py-3 font-bold sm:px-5">Needs attention <span className="ml-1 font-normal text-muted-foreground">{alerts.length}</span></h2>
      <ul className="divide-y">
        {(all ? alerts : alerts.slice(0, FEW)).map((a) => (
          <li key={`${a.item.id}${a.level}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-5">
            <span className={`w-24 shrink-0 border px-2 py-0.5 text-center text-xs font-semibold ${TAG[a.level][1]}`}>{TAG[a.level][0]}</span>
            <div className="min-w-[12rem] flex-1">
              <h3 className="break-words text-sm font-bold">{nameOf(a.item)}</h3>
              <p className="text-sm text-muted-foreground">{a.text}.</p>
            </div>
            <Button tone="line" aria-label={`Update ${nameOf(a.item)}`} onClick={() => onOpen(a.item)}>Update</Button>
          </li>
        ))}
      </ul>
      {alerts.length > FEW && <button type="button" onClick={() => setAll(!all)} className="w-full border-t px-5 py-3 text-sm font-semibold hover:bg-accent">{all ? "Show fewer" : `Show all ${alerts.length}`}</button>}
    </section>
  );
}

function Findings({ found, onAdd }: { found: Found[]; onAdd: (f: Found) => void }) {
  const vault = useVault();
  const job = useJob();
  const [all, setAll] = useState(false);
  const ignore = (f: Found) =>
    void job.run(async () => {
      const before = vault.prefs.ignored;
      await vault.setPrefs({ ignored: [...before, sourceOf(f)] });
      toast.success(`${titleOf(f)} will not be suggested again.`);
    }).then((ok) => !ok && toast.error("That could not be saved. Try again."));
  return (
    <section data-sheet="orange" className="grid-paper border" aria-labelledby="kl-found">
      <div className="px-4 py-4 sm:px-5">
        <h2 id="kl-found" className="text-lg font-bold [font-stretch:108%]">Found in your statements</h2>
        <p className="mt-0.5 max-w-[62ch] text-sm">These payments look like things your family should know about. Add the ones that are, so they are easy to find later.</p>
      </div>
      <ul data-sheet="white" className="divide-y border-t">
        {(all ? found : found.slice(0, FEW)).map((f) => (
          <li key={`${f.type}${f.provider}${f.amount}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-5">
            <div className="min-w-[12rem] flex-1">
              <h3 className="break-words text-sm font-bold">{titleOf(f)}</h3>
              <p className="text-sm text-muted-foreground">{describe(f)}</p>
            </div>
            <div className="flex gap-2">
              <Button tone="line" disabled={job.busy} aria-label={`Ignore ${titleOf(f)}, ${describe(f)}`} onClick={() => ignore(f)}>Ignore</Button>
              <Button aria-label={`Add ${titleOf(f)}, ${describe(f)}`} onClick={() => onAdd(f)}>Add</Button>
            </div>
          </li>
        ))}
        {found.length > FEW && <li><button type="button" onClick={() => setAll(!all)} className="w-full px-5 py-3 text-sm font-semibold hover:bg-accent">{all ? "Show fewer" : `Show all ${found.length}`}</button></li>}
      </ul>
    </section>
  );
}

function Card({ item, payment, onAct }: { item: Rec; payment?: Found; onAct: (act: "edit" | "share" | "delete" | "open") => void }) {
  const { userId } = useVault();
  const docs = useItems("zk_document");
  const d = item.data;
  const log = (action: "reveal" | "copy") => () => void logAction(userId, action, "record", item.id);
  const doc = docs.find((x) => x.id === d.documentId);
  const facts = recordFields(d).filter((f) => f.label !== "Number" && f.label !== "Notes");
  if (TYPES[d.type].nominee && !d.nominee) facts.push({ label: "Nominee", value: "Not checked" });
  return (
    <li className="min-w-0 border p-4">
      <div className="flex items-start justify-between gap-2">
        <h3 className="min-w-0 break-words pt-1.5 font-bold leading-snug">{d.name}</h3>
        <div className="-mr-2 flex shrink-0">
          <IconButton label={`Share ${d.name}`} onClick={() => onAct("share")}><Share2 className="h-4 w-4" /></IconButton>
          <IconButton label={`Edit ${d.name}`} onClick={() => onAct("edit")}><Pencil className="h-4 w-4" /></IconButton>
          <IconButton label={`Delete ${d.name}`} onClick={() => onAct("delete")}><Trash2 className="h-4 w-4" /></IconButton>
        </div>
      </div>
      <Line label="Number" secret value={d.number} onReveal={log("reveal")} onCopy={log("copy")} />
      <dl className="mt-2 grid gap-2 text-sm">
        {facts.map((f) => (
          <div key={f.label}><dt className="text-xs text-muted-foreground">{f.label}</dt><dd className="break-words">{f.value}</dd></div>
        ))}
        {payment && <div><dt className="text-xs text-muted-foreground">In your statements</dt><dd>{describe(payment)}</dd></div>}
      </dl>
      {d.notes && <p className="mt-3 whitespace-pre-wrap break-words border-t pt-2 text-sm text-muted-foreground">{d.notes}</p>}
      {doc && <Button tone="line" className="mt-3 max-w-full" onClick={() => onAct("open")}><FileText className="h-4 w-4 shrink-0" /> <span className="truncate">{doc.data.name}</span></Button>}
    </li>
  );
}

type Doing = { act: "add"; start?: RecordData } | { act: "edit" | "share" | "delete" | "open"; item: Rec } | { act: "update"; item: Item<"card"> | Item<"bank"> } | { act: "calendar" } | null;

export default function Family() {
  const vault = useVault();
  const navigate = useNavigate();
  const records = useItems("record");
  const statements = useItems("statement");
  const docs = useItems("zk_document");
  const [doing, setDoing] = useState<Doing>(null);
  const close = () => setDoing(null);

  const all = useMemo(() => findRecords(statements.flatMap((s) => s.data.txns)), [statements]);
  const found = useMemo(() => newFindings(all, records.map((r) => r.data), vault.prefs.ignored), [all, records, vault.prefs.ignored]);
  const alerts = useMemo(() => attention(vault.items), [vault.items]);
  const dates = useMemo(() => datesOf(vault.items), [vault.items]);
  const groups = TYPE_LIST.map((t) => [t, records.filter((r) => r.data.type === t)] as const).filter(([, list]) => list.length);

  const add = <Button onClick={() => setDoing({ act: "add" })}><Plus className="h-4 w-4" /> Add by hand</Button>;
  const doc = doing?.act === "open" ? docs.find((x) => x.id === doing.item.data.documentId) : undefined;

  return (
    <>
      <Head
        title="Family file"
        action={<>{dates.length > 0 && <Button tone="line" onClick={() => setDoing({ act: "calendar" })}><CalendarPlus className="h-4 w-4" /> Add dates to calendar</Button>}{add}</>}
      >
        What your family has, where the papers are and who the nominee is. Encrypted on this device before it is saved.
      </Head>
      <div className="grid gap-6">
        <PracticeDue />
        {found.length > 0 && <Findings found={found} onAdd={(f) => setDoing({ act: "add", start: fromFinding(f) })} />}
        {alerts.length > 0 && <Attention alerts={alerts} onOpen={(item) => setDoing(item.kind === "record" ? { act: "edit", item } : { act: "update", item })} />}
        {!records.length && (
          <Empty title="Nothing in the file yet" action={<>{!statements.length && <Button onClick={() => navigate("/dashboard/finance")}>Add a bank statement</Button>}{add}</>}>
            {statements.length
              ? found.length ? "Add what was found above, or write down a policy, loan or property yourself." : "No policies, loans or savings were found in your statements. You can add them yourself."
              : "Kryptes can find policies, loans and savings in a bank statement, read on this device. A full year finds the most."}
          </Empty>
        )}
        {groups.map(([type, list]) => (
          <section key={type}>
            <h2 className="mb-3 font-bold">{TYPES[type].label} <span className="ml-1 font-normal text-muted-foreground">{list.length}</span></h2>
            <ul className="grid items-start gap-4 md:grid-cols-2 2xl:grid-cols-3">
              {list.map((item) => <Card key={item.id} item={item} payment={all.find((f) => isSource(item.data.source, f))} onAct={(act) => setDoing({ act, item })} />)}
            </ul>
          </section>
        ))}
        <EmergencyPanel />
      </div>

      {doing?.act === "add" && <RecordForm start={doing.start} onClose={close} />}
      {doing?.act === "edit" && <RecordForm item={doing.item} onClose={close} />}
      {doing?.act === "update" && (doing.item.kind === "card" ? <CardForm item={doing.item} onClose={close} /> : <BankForm item={doing.item} onClose={close} />)}
      {doing?.act === "share" && <ShareModal kind="record" itemId={doing.item.id} title={doing.item.data.name} fields={recordFields(doing.item.data)} onClose={close} />}
      {doc && <Preview doc={doc} onClose={close} />}
      {doing?.act === "delete" && (
        <Confirm title={`Delete ${doing.item.data.name}?`} action="Delete" onClose={close} onConfirm={() => vault.remove(doing.item.id, "record")}>
          This removes it from the family file. It does not cancel anything. This cannot be undone.
        </Confirm>
      )}
      {doing?.act === "calendar" && (
        <Modal title="Add dates to your calendar" onClose={close}>
          <div className="grid gap-4 text-sm leading-relaxed">
            <p>Your calendar can remind you even when Kryptes is closed. This file holds the names and dates below and is not encrypted, so anyone who can see your calendar can read them.</p>
            <ul className="max-h-64 divide-y overflow-auto border">
              {dates.map((x) => <li key={x.id} className="flex justify-between gap-4 px-3 py-2"><span className="min-w-0 break-words">{x.title}</span><span className="shrink-0 tabular-nums text-muted-foreground">{showDate(x.date)}</span></li>)}
            </ul>
            <div className="flex justify-end gap-2">
              <Button tone="line" onClick={close}>Cancel</Button>
              <Button onClick={() => (save(new Blob([calendar(dates)], { type: "text/calendar" }), "kryptes-dates.ics"), close())}>Download calendar file</Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
