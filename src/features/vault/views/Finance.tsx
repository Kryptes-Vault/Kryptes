import { useMemo, useState } from "react";
import { FileUp, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { watchCover } from "../lib/cover";
import { findRecords, newFindings, returnedPayments } from "../lib/family";
import type { Item, Txn } from "../lib/items";
import { pdfWords, PdfPasswordNeeded } from "../lib/pdf";
import {
  byMonth, dropRepeats, INCOME, insights, type Month, monthName, payee, readCsvStatement, readPdfStatement, rupees, SPEND_CATEGORIES, withCategories,
} from "../lib/statements";
import { Button, Confirm, Empty, Form, Head, IconButton, Modal, openFile, Pick, SecretField, Tabs, useJob } from "../ui";
import { useItems, useVault } from "../VaultContext";

const CATEGORIES = [INCOME, ...SPEND_CATEGORIES];
/** Two hues checked for colour-blind separation on white */
const IN = "#2a78d6";
const OUT = "#c84a04";

function Import({ onClose }: { onClose: () => void }) {
  const vault = useVault();
  const statements = useItems("statement");
  const job = useJob();
  const [file, setFile] = useState<File | null>(null);
  const [needsPassword, setNeedsPassword] = useState(false);
  const [password, setPassword] = useState("");
  const [read, setRead] = useState<{ txns: Txn[]; repeats: number } | null>(null);

  const load = (f: File, pw?: string) =>
    job.run(async () => {
      try {
        const pdf = f.type === "application/pdf" || /\.pdf$/i.test(f.name);
        if (!pdf && /\.xlsx?$/i.test(f.name)) throw new Error("Excel files are not supported yet. Choose CSV or PDF when you download the statement.");
        const raw = pdf ? readPdfStatement(await pdfWords(await f.arrayBuffer(), pw)) : readCsvStatement(await f.text());
        const all = withCategories(raw, vault.prefs.rules);
        const fresh = dropRepeats(all, statements.flatMap((s) => s.data.txns));
        setRead({ txns: fresh, repeats: all.length - fresh.length });
        setNeedsPassword(false);
      } catch (e) {
        if (e instanceof PdfPasswordNeeded) setNeedsPassword(true);
        throw e;
      }
    });

  if (read && file) {
    const total = (sign: 1 | -1) => read.txns.reduce((s, t) => s + (Math.sign(t.amount) === sign ? Math.abs(t.amount) : 0), 0);
    return (
      <Modal title="Check before saving" note={file.name} onClose={onClose} wide>
        <Form
          submit={read.txns.length ? `Save ${read.txns.length} transactions` : "Close"} busy={job.busy} error={job.error} onCancel={onClose}
          onSubmit={async () => {
            if (!read.txns.length || (await job.run(() => vault.add("statement", { name: file.name, txns: read.txns })))) onClose();
          }}
        >
          <p className="text-sm">
            {read.txns.length} new transactions: {rupees(total(1), true)} in and {rupees(total(-1), true)} out.
            {read.repeats > 0 && ` ${read.repeats} were already saved and are left out.`} Compare these totals with your statement.
          </p>
          {read.txns.length > 0 && (
            <div className="max-h-[45dvh] overflow-auto border">
              <table className="w-full text-sm">
                <tbody>
                  {read.txns.map((t, i) => (
                    <tr key={i} className="border-b last:border-b-0">
                      <td className="whitespace-nowrap px-3 py-2 tabular-nums text-muted-foreground">{t.date}</td>
                      <td className="break-words px-3 py-2">{t.text}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{t.amount > 0 ? "+" : "−"}{rupees(Math.abs(t.amount), true)}</td>
                      <td className="w-px py-1 pr-1">
                        <IconButton label={`Leave out ${t.text}`} onClick={() => setRead({ ...read, txns: read.txns.filter((x) => x !== t) })}><Trash2 className="h-4 w-4" /></IconButton>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Form>
      </Modal>
    );
  }

  const choose = async () => {
    const [f] = await openFile(".csv,.pdf,text/csv,application/pdf");
    if (!f) return;
    setFile(f);
    setNeedsPassword(false);
    setPassword("");
    await load(f);
  };
  return (
    <Modal title="Add a statement" onClose={onClose}>
      <Form submit={needsPassword ? "Open PDF" : "Choose a file"} busy={job.busy} error={job.error} onCancel={onClose} onSubmit={() => void (needsPassword && file ? load(file, password) : choose())}>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Download a CSV or PDF statement from your bank's website or app. It is read on this device, and only the encrypted result is saved. CSV gives the most accurate result.
        </p>
        {needsPassword && <SecretField label={`Password for ${file?.name}`} autoFocus required value={password} onChange={(e) => setPassword(e.target.value)} hint="Banks often use part of your name and date of birth. It is not saved." />}
      </Form>
    </Modal>
  );
}

/** A clean top value for the axis, so the gridlines land on round numbers. */
function ceiling(v: number) {
  const unit = 10 ** Math.floor(Math.log10(Math.max(v, 1)));
  return [1, 2, 4, 5, 10].map((n) => n * unit).find((n) => n >= v)!;
}
const compact = (paise: number) => new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 }).format(paise / 100);

function Cashflow({ months, month, onPick }: { months: Month[]; month: string; onPick: (m: string) => void }) {
  const [over, setOver] = useState<string | null>(null);
  const shown = months.slice(-12);
  const top = ceiling(Math.max(...shown.flatMap((m) => [m.income, m.spent]), 100));
  const tip = shown.find((m) => m.month === over);
  return (
    <section className="border p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-bold">Money in and out</h2>
        <div className="flex gap-4 text-xs text-muted-foreground">
          {[["In", IN], ["Out", OUT]].map(([t, c]) => <span key={t} className="flex items-center gap-1.5"><i className="h-2.5 w-2.5" style={{ background: c }} />{t}</span>)}
        </div>
      </div>
      <p className="mt-1 h-5 text-sm tabular-nums text-muted-foreground" aria-live="polite">{tip ? `${monthName(tip.month)}: ${rupees(tip.income)} in, ${rupees(tip.spent)} out` : "Choose a month to see its details."}</p>
      <div className="mt-4 flex">
        <div className="flex h-44 w-12 flex-col justify-between pr-2 text-right text-[11px] leading-none tabular-nums text-muted-foreground" aria-hidden>
          {[1, 0.5, 0].map((f) => <span key={f} className={f === 1 ? "-mt-1" : f ? "" : "-mb-1"}>{compact(top * f)}</span>)}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative flex h-44 border-b line-strong">
            {[0, 50].map((t) => <span key={t} aria-hidden className="absolute inset-x-0 h-px bg-border" style={{ top: `${t}%` }} />)}
            {shown.map((m) => (
              <button
                key={m.month} type="button" aria-pressed={m.month === month} onClick={() => onPick(m.month)}
                onPointerEnter={() => setOver(m.month)} onPointerLeave={() => setOver(null)} onFocus={() => setOver(m.month)} onBlur={() => setOver(null)}
                aria-label={`${monthName(m.month)}: ${rupees(m.income)} in, ${rupees(m.spent)} out`}
                className={cn("relative flex min-w-0 flex-1 items-end justify-center gap-0.5 px-1", m.month === month ? "bg-[hsl(var(--accent))]" : "hover:bg-[hsl(var(--accent)/0.6)]")}
              >
                {([[m.income, IN], [m.spent, OUT]] as const).map(([v, c]) => (
                  <i key={c} className="w-full max-w-5 rounded-t-[4px]" style={{ height: `${(v / top) * 100}%`, minHeight: v ? 2 : 0, background: c }} />
                ))}
              </button>
            ))}
          </div>
          <div className="mt-2 flex text-center text-[11px] text-muted-foreground" aria-hidden>
            {shown.map((m, i) => <span key={m.month} className={cn("min-w-0 flex-1 truncate", shown.length > 6 && (shown.length - 1 - i) % 2 && "max-sm:invisible")}>{monthName(m.month, "short")}</span>)}
          </div>
        </div>
      </div>
    </section>
  );
}

function Spending({ month }: { month: Month }) {
  const rows = Object.entries(month.byCategory).sort((a, b) => b[1] - a[1]);
  return (
    <section className="border p-5">
      <h2 className="font-bold">Where it went</h2>
      {!rows.length && <p className="mt-2 text-sm text-muted-foreground">No money went out this month.</p>}
      <ul className="mt-4 grid gap-3">
        {rows.map(([name, v]) => (
          <li key={name} title={`${name}: ${rupees(v, true)}, ${Math.round((v / month.spent) * 100)}% of what went out`}>
            <div className="mb-1 flex justify-between text-sm"><span>{name}</span><span className="tabular-nums">{rupees(v)}</span></div>
            <div className="h-2.5"><div className="h-full rounded-r-[4px]" style={{ width: `${Math.max(0.5, (v / rows[0][1]) * 100)}%`, background: OUT }} /></div>
          </li>
        ))}
      </ul>
    </section>
  );
}

const SENT_BACK = "Sent back";
type Line = Txn & { from: Item<"statement">; index: number };

function Transactions({ month, statements, returned }: { month: string; statements: Item<"statement">[]; returned: Set<Txn> }) {
  const vault = useVault();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const lines = useMemo(
    () => statements.flatMap((from) => from.data.txns.map((t, index): Line => ({ ...t, category: returned.has(t) ? SENT_BACK : t.category, from, index }))).filter((t) => t.date.startsWith(month)).sort((a, b) => b.date.localeCompare(a.date)),
    [statements, month, returned],
  );
  const shown = lines.filter((t) => (category === "All" || t.category === category) && t.text.toLowerCase().includes(query.trim().toLowerCase()));

  /** Changes this one and every other payment to the same place, and remembers it for the next statement. */
  const recategorise = async (line: Line, next: string) => {
    const key = payee(line.text);
    const same = (t: Txn, s: Item<"statement">, i: number) => (s.id === line.from.id && i === line.index) || (!!key && payee(t.text) === key && t.amount > 0 === line.amount > 0);
    let changed = 0;
    try {
      for (const s of statements) {
        if (!s.data.txns.some((t, i) => same(t, s, i) && t.category !== next)) continue;
        await vault.update(s, { ...s.data, txns: s.data.txns.map((t, i) => (same(t, s, i) && t.category !== next ? (changed++, { ...t, category: next }) : t)) });
      }
      if (key) await vault.setPrefs({ rules: { ...vault.prefs.rules, [key]: next } });
      toast.success(changed > 1 ? `${changed} payments moved to ${next}.` : `Moved to ${next}.`);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <section className="border">
      <div className="flex flex-wrap items-center gap-3 border-b p-4">
        <h2 className="mr-auto font-bold">Transactions</h2>
        <input type="search" aria-label="Search transactions" placeholder="Search" className="field max-w-56" value={query} onChange={(e) => setQuery(e.target.value)} />
        <Pick label="Category" hideLabel className="w-40" options={["All", ...new Set(lines.map((l) => l.category))]} value={category} onChange={(e) => setCategory(e.target.value)} />
      </div>
      <ul className="divide-y">
        {shown.map((t) => (
          <li key={`${t.from.id}${t.index}`} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-4 py-2.5 text-sm sm:grid-cols-[5.5rem_1fr_9.5rem_8rem]">
            <span className="tabular-nums text-muted-foreground max-sm:order-3">{t.date}</span>
            <span className="min-w-0 break-words max-sm:order-1">{t.text}</span>
            {t.category === SENT_BACK ? (
              <span className="px-2 leading-9 text-muted-foreground max-sm:order-4" title="The payment and the money that came back cancel out, so neither is counted">{SENT_BACK}</span>
            ) : (
              <select aria-label={`Category of ${t.text}`} value={t.category} onChange={(e) => void recategorise(t, e.target.value)} className="h-9 border bg-transparent px-2 max-sm:order-4">
                {[...new Set([...CATEGORIES, t.category])].map((c) => <option key={c}>{c}</option>)}
              </select>
            )}
            <span className="text-right tabular-nums max-sm:order-2">{t.amount > 0 ? "+" : "−"}{rupees(Math.abs(t.amount), true)}</span>
          </li>
        ))}
        {!shown.length && <li className="p-6 text-center text-sm text-muted-foreground">Nothing matches.</li>}
      </ul>
    </section>
  );
}

export default function Finance() {
  const vault = useVault();
  const statements = useItems("statement");
  const [tab, setTab] = useState<"overview" | "statements">("overview");
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Item<"statement"> | null>(null);
  const [chosen, setChosen] = useState("");
  const txns = useMemo(() => statements.flatMap((s) => s.data.txns), [statements]);
  const returned = useMemo(() => new Set([...returnedPayments(txns)].flat()), [txns]);
  const months = useMemo(() => byMonth(txns, returned), [txns, returned]);
  const records = useItems("record");
  const found = useMemo(() => newFindings(findRecords(txns), records.map((r) => r.data), vault.prefs.ignored).length, [txns, records, vault.prefs.ignored]);
  const unpaid = useMemo(() => watchCover(vault.items).filter((c) => c.state === "unpaid" || c.state === "returned"), [vault.items]);
  const month = months.find((m) => m.month === chosen) ?? months.at(-1);
  const add = <Button onClick={() => setAdding(true)}><FileUp className="h-4 w-4" /> Add statement</Button>;

  return (
    <>
      <Head title="Finance" action={add}>Your bank statements, read and added up on this device.</Head>
      {!month ? (
        <Empty title="No statements yet" action={add}>Add a CSV or PDF statement from your bank to see where your money goes each month.</Empty>
      ) : (
        <>
          {unpaid.length > 0 && (
            <p role="status" className="mb-5 flex flex-wrap items-center justify-between gap-3 border border-red-700 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
              {unpaid.length === 1 ? `No payment was found for ${unpaid[0].item.data.name}.` : `No payment was found for ${unpaid.length} policies.`}
              <Link to="/dashboard/family" className="btn btn-sm btn-line">See Cover watch</Link>
            </p>
          )}
          {found > 0 && (
            <p data-sheet="orange" className="mb-5 flex flex-wrap items-center justify-between gap-3 border px-4 py-3 text-sm">
              {found === 1 ? "1 policy, loan or saving" : `${found} policies, loans or savings`} found in your statements.
              <Link to="/dashboard/family" className="btn btn-sm">See what was found</Link>
            </p>
          )}
          <Tabs label="View" value={tab} onChange={setTab} options={[["overview", "Overview"], ["statements", "Statements", statements.length]]} />
          {tab === "overview" ? (
            <div className="grid gap-5">
              <Pick label="Month" hideLabel className="max-w-52" options={[...months].reverse().map((m) => [m.month, monthName(m.month)] as [string, string])} value={month.month} onChange={(e) => setChosen(e.target.value)} />
              <dl className="grid border sm:grid-cols-3 sm:divide-x max-sm:divide-y">
                {([["Money in", month.income], ["Money out", month.spent], [month.income >= month.spent ? "Kept" : "Overspent", Math.abs(month.income - month.spent)]] as const).map(([k, v]) => (
                  <div key={k} className="p-5"><dt className="text-sm text-muted-foreground">{k}</dt><dd className="mt-1 text-2xl font-bold">{rupees(v)}</dd></div>
                ))}
              </dl>
              <div className="grid items-start gap-5 xl:grid-cols-2">
                <Cashflow months={months} month={month.month} onPick={setChosen} />
                <Spending month={month} />
              </div>
              <ul className="grid gap-2 border bg-accent p-5 text-sm leading-relaxed">
                {insights(months, month.month, txns, returned).map((s) => <li key={s}>{s}</li>)}
              </ul>
              <Transactions month={month.month} statements={statements} returned={returned} />
            </div>
          ) : (
            <ul className="divide-y border">
              {statements.map((s) => {
                const dates = s.data.txns.map((t) => t.date).sort();
                return (
                  <li key={s.id} className="flex items-center gap-4 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <h2 className="truncate text-sm font-bold">{s.data.name}</h2>
                      <p className="text-xs text-muted-foreground">{s.data.txns.length} transactions, {dates[0]} to {dates.at(-1)}</p>
                    </div>
                    <IconButton label={`Delete ${s.data.name}`} onClick={() => setRemoving(s)}><Trash2 className="h-4 w-4" /></IconButton>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
      {adding && <Import onClose={() => setAdding(false)} />}
      {removing && (
        <Confirm title={`Delete ${removing.data.name}?`} action="Delete" onClose={() => setRemoving(null)} onConfirm={() => vault.remove(removing.id, "statement")}>
          Its {removing.data.txns.length} transactions leave your totals. This cannot be undone.
        </Confirm>
      )}
    </>
  );
}
