import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowRight, Eye, EyeOff, FileText, Flame, Landmark, Lock, LockOpen, RotateCcw, Search, X, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { watchCover } from "@/features/vault/lib/cover";
import { findRecords, titleOf } from "@/features/vault/lib/family";
import { healthOf, listed } from "@/features/vault/lib/health";
import type { Item } from "@/features/vault/lib/items";
import { lock, totp, unlock, type Locked } from "./demoCrypto";
import { Scene3D } from "./three/Scene3D";
import { Head, Num, Panel, Sheet } from "./sheet";

/* ------------------------------------------------------------ S-01 */

const AREAS = [
  { area: "Passwords", keep: "Logins for every site and app", does: "Save, generate and copy them, and see which to change" },
  { area: "Documents", keep: "PDF, PNG, JPG and WebP files", does: "Search, preview, convert and download them" },
  { area: "Cards and banks", keep: "Debit and credit cards, bank accounts", does: "Look one up, hidden until you ask" },
  { area: "Finance", keep: "Bank statements", does: "See what came in and where it went" },
  { area: "Family file", keep: "Policies, loans, savings and property", does: "Find them in statements, and see if a premium was missed" },
  { area: "Emergency access", keep: "A printed sheet for your family", does: "Opens after a wait of 3 to 30 days that you can stop" },
  { area: "2FA codes", keep: "Google, Microsoft, Authy and Apple codes", does: "Read the current code beside its login" },
  { area: "Sharing", keep: "One secret at a time", does: "Send a link that works once" },
];

export function VaultSheet() {
  return (
    <Sheet id="vault" tone="white" title="Vault schedule">
      <div className="grid gap-12 [&>*]:min-w-0 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <Head title="One vault, instead of six places to look.">
          Your passport is in a chat, your card is in a photo, your codes are on an old phone. Kryptes gives each of them a
          fixed place.
        </Head>
        <div className="border bg-card">
          <div className="hidden grid-cols-[8.5rem_1fr_1fr] gap-4 border-b line-strong px-4 py-3 sm:grid">
            {["Area", "What you keep", "What you do"].map((h) => <span key={h} className="caps text-muted-foreground">{h}</span>)}
          </div>
          <ul>
            {AREAS.map((a) => (
              <li key={a.area} className="grid gap-x-4 gap-y-1 border-b px-4 py-4 text-[15px] leading-snug last:border-b-0 sm:grid-cols-[8.5rem_1fr_1fr]">
                <span className="font-semibold">{a.area}</span>
                <span className="text-muted-foreground">{a.keep}</span>
                <span>{a.does}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Sheet>
  );
}

/* ------------------------------------------------------------ S-02 */

const STAGES = [
  { name: "Type", what: "You save a login on your device" },
  { name: "Lock", what: "Your master password makes the key" },
  { name: "Store", what: "Only the scrambled version is sent" },
  { name: "Unlock", what: "Your device turns it back" },
];

/** Encrypts whatever the visitor types, for real, in their own browser */
function TryLock() {
  const [secret, setSecret] = useState("maple-Train-72-orbit");
  const [password, setPassword] = useState("correct horse");
  const [locked, setLocked] = useState<Locked | null>(null);
  const [attempt, setAttempt] = useState("");
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  const doLock = async (e: FormEvent) => {
    e.preventDefault();
    setLocked(await lock(secret, password));
    setAttempt("");
    setResult(null);
  };
  const doOpen = async (e: FormEvent) => {
    e.preventDefault();
    const plain = await unlock(locked!, attempt);
    setResult(plain === null ? { ok: false, text: "Wrong password. It stays shut." } : { ok: true, text: plain });
  };

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-2">
      <Panel label="Your side: lock something">
        <form onSubmit={doLock} className="grid gap-4 p-4 md:p-5">
          <label className="grid gap-1.5 text-sm font-medium" htmlFor="kl-secret">
            Anything you like
            <input id="kl-secret" className="field" required maxLength={80} autoComplete="off" value={secret} onChange={(e) => setSecret(e.target.value)} />
          </label>
          <label className="grid gap-1.5 text-sm font-medium" htmlFor="kl-master">
            A made-up master password
            <input id="kl-master" className="field" required maxLength={80} autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <button className="btn justify-self-start"><Lock className="h-4 w-4" /> Lock it</button>
          <p className="text-sm text-muted-foreground">This runs in your browser. Nothing you type here is sent anywhere.</p>
        </form>
      </Panel>
      <Panel label="Our side: what we would store">
        <div className="grid gap-4 p-4 md:p-5">
          <div className="relative min-h-[6.5rem] border border-foreground bg-background p-3">
            {locked ? (
              <p key={locked.shown} className="settle mono break-all text-[13px] leading-relaxed">{locked.shown}</p>
            ) : (
              <p className="text-sm text-muted-foreground">Nothing yet. Lock something on your side.</p>
            )}
          </div>
          <form onSubmit={doOpen} className="grid gap-1.5">
            <label htmlFor="kl-try" className="text-sm font-medium">Try to open it</label>
            <div className="flex gap-2">
              <input id="kl-try" className="field" required disabled={!locked} autoComplete="off" placeholder="Master password" value={attempt} onChange={(e) => setAttempt(e.target.value)} />
              <button className="btn btn-line shrink-0" disabled={!locked}><LockOpen className="h-4 w-4" /> Open</button>
            </div>
          </form>
          <p aria-live="polite" className="min-h-[1.5rem] text-[15px] font-semibold">
            {result && <span className="break-all">{result.ok ? `It says: ${result.text}` : result.text}</span>}
          </p>
        </div>
      </Panel>
    </div>
  );
}

const SAMPLES = ([["Email", "sunshine@123"], ["Food app", "Priya1994"], ["Shopping", "Priya1994"], ["Bank", "river-lamp-cotton-9"]] as const).map(
  ([title, password]): Item<"password"> => ({ id: title, kind: "password", createdAt: "", updatedAt: "", data: { title, password, url: "", username: "", category: "", notes: "" } }),
);
/** The vault's own check, on made-up passwords. */
const CHECKED = healthOf(SAMPLES);

function CheckPanel() {
  return (
    <div data-sheet="white" className="mt-6 border">
      <h3 className="caps border-b px-4 py-3 text-muted-foreground">Password check, with made-up passwords</h3>
      <ul>
        {SAMPLES.map(({ id, data }) => {
          const h = CHECKED.get(id);
          return (
            <li key={id} className="grid gap-x-4 gap-y-1 border-b px-4 py-3.5 text-[15px] sm:grid-cols-[7rem_13rem_1fr] sm:items-center">
              <span className="font-semibold">{id}</span>
              <span className="mono break-all text-[13px]">{data.password}</span>
              <span className="flex items-start gap-2">
                {h ? <X aria-hidden className="tint mt-0.5 h-4 w-4 shrink-0" /> : <Check aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />}
                {h ? [h.weak, h.reused.length ? `Also used for ${listed(h.reused)}.` : ""].filter(Boolean).join(" ") : "Nothing to change."}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="px-4 py-4 text-sm leading-relaxed text-muted-foreground">Kryptes shows which passwords are weak or used twice, on your device. If you ask, it also checks them against known leaks, without sending a password to anyone.</p>
    </div>
  );
}

export function PasswordsSheet() {
  return (
    <Sheet id="passwords" tone="orange" title="Passwords">
      <Head title="Locked before it leaves your device.">
        Your master password never comes to us, so we can't open your logins. Neither can anyone who breaks into our
        storage. Try it below.
      </Head>
      <ol data-sheet="white" className="mt-12 grid border sm:grid-cols-2 lg:grid-cols-4">
        {STAGES.map((s, i) => (
          <li key={s.name} className="border-b p-5 last:border-b-0 sm:odd:border-r lg:border-b-0 lg:border-r lg:last:border-r-0">
            <div className="flex items-center gap-2.5 font-semibold"><Num n={i + 1} className="tint" />{s.name}</div>
            <p className="mt-3 text-[15px] leading-snug text-muted-foreground">{s.what}</p>
          </li>
        ))}
      </ol>
      <TryLock />
      <CheckPanel />
    </Sheet>
  );
}

/* ------------------------------------------------------------ S-03 */

const DOCS = [
  { name: "Passport", tags: "identity travel", type: "PDF", size: "1.2 MB" },
  { name: "Driving licence", tags: "identity car", type: "JPG", size: "840 KB" },
  { name: "Degree certificate", tags: "education college", type: "PNG", size: "2.1 MB" },
  { name: "Health insurance", tags: "policy medical", type: "PDF", size: "410 KB" },
  { name: "Rent agreement", tags: "home contract", type: "PDF", size: "690 KB" },
];

function DocumentFinder() {
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState("Passport");
  const found = useMemo(() => DOCS.filter((d) => `${d.name} ${d.tags}`.toLowerCase().includes(query.trim().toLowerCase())), [query]);
  const doc = found.find((d) => d.name === picked) ?? found[0];
  return (
    <div className="mt-12 grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
      <Panel label="Example documents">
        <div className="p-4 md:p-5">
          <label className="relative block">
            <span className="sr-only">Search the example documents</span>
            <Search aria-hidden className="absolute left-3 top-3.5 h-4 w-4 text-muted-foreground" />
            <input className="field !pl-10" placeholder='Try "identity" or "rent"' value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <ul className="mt-4 min-h-[17.5rem] border-t">
            {found.map((d) => (
              <li key={d.name} className="border-b">
                <button
                  type="button"
                  onClick={() => setPicked(d.name)}
                  aria-pressed={d === doc}
                  className={cn("flex h-14 w-full items-center gap-3 border-l-[3px] px-3 text-left transition-colors hover:bg-accent", d === doc ? "border-l-[hsl(var(--tint))] bg-accent" : "border-l-transparent")}
                >
                  <FileText aria-hidden className="tint h-5 w-5 shrink-0" />
                  <span className="min-w-0 flex-1 truncate font-medium">{d.name}</span>
                  <span className="mono text-[12px] text-muted-foreground">{d.type}</span>
                  <span className="mono w-16 text-right text-[12px] text-muted-foreground">{d.size}</span>
                </button>
              </li>
            ))}
            {!found.length && <li className="px-3 py-5 text-[15px] text-muted-foreground">No example matches that. Try "policy".</li>}
          </ul>
        </div>
      </Panel>
      <Panel label="Selected document">
        <div className="grid place-items-center px-5 py-8">
          <svg viewBox="0 0 300 250" className="w-full max-w-[340px]" role="img" aria-label={doc ? `Drawing of ${doc.name}` : "Empty page"}>
            <path d="M75 12 H195 L235 52 V232 H75 Z" fill="hsl(var(--card))" stroke="hsl(var(--foreground))" strokeWidth={1.75} />
            <path d="M195 12 V52 H235" fill="hsl(var(--accent))" stroke="hsl(var(--foreground))" strokeWidth={1.75} />
            {doc && (
              <g key={doc.name} className="settle">
                <text x={93} y={84} fontSize={doc.name.length > 15 ? 13.5 : 16} fontWeight={700} fill="hsl(var(--foreground))">{doc.name}</text>
                <rect x={93} y={100} width={42} height={50} fill="none" stroke="hsl(var(--tint))" strokeWidth={1.5} />
                <circle cx={114} cy={118} r={8} fill="none" stroke="hsl(var(--tint))" strokeWidth={1.5} />
                <path d="M99 147 a15 13 0 0 1 30 0" fill="none" stroke="hsl(var(--tint))" strokeWidth={1.5} />
                {[106, 120, 134, 148, 172, 186, 200].map((y, i) => (
                  <path key={y} d={`M${i < 4 ? 147 : 93} ${y} H${[217, 205, 217, 190, 217, 217, 170][i]}`} stroke="hsl(var(--strong))" strokeWidth={2} />
                ))}
              </g>
            )}
            <path d="M52 12 V232 M46 12 H58 M46 232 H58" stroke="hsl(var(--strong))" strokeWidth={1} />
            <text x={44} y={122} fontSize={11} textAnchor="middle" transform="rotate(-90 44 122)" className="mono" fill="hsl(var(--muted-foreground))">{doc?.size ?? ""}</text>
          </svg>
        </div>
        <p className="border-t px-4 py-4 text-[15px] leading-relaxed text-muted-foreground md:px-5">
          Previews open on your device after it unlocks the file. You can save a copy in another format too.
        </p>
      </Panel>
    </div>
  );
}

export function DocumentsSheet() {
  return (
    <Sheet id="documents" tone="white" title="Document locker">
      <Head title="Passport, degree, policy. Found in one search.">
        Add a scan or a photo once. The file is locked in your browser first, then uploaded, so what we store can't be read
        without your key.
      </Head>
      <DocumentFinder />
    </Sheet>
  );
}

/* ------------------------------------------------------------ S-04 */

/** Shown until the 3D cards are ready */
function FlatCard({ shown }: { shown: boolean }) {
  return (
    <div className="relative w-[84%] max-w-[400px]">
      <div aria-hidden className="absolute inset-0 -translate-y-4 translate-x-4 rounded-2xl border border-foreground" />
      <div aria-hidden className="absolute inset-0 -translate-y-2 translate-x-2 rounded-2xl border border-foreground bg-card" />
      <div data-sheet="orange" className="relative flex aspect-[1.586] flex-col justify-between rounded-2xl p-[6%]">
        <div className="flex items-start justify-between">
          <span className="text-lg font-bold">Everyday debit</span>
          <svg viewBox="0 0 44 34" className="h-9 w-11" aria-hidden>
            <rect x={1} y={1} width={42} height={32} rx={5} fill="none" stroke="currentColor" strokeWidth={2} />
            <path d="M1 12 H15 V22 H1 M43 12 H29 V22 H43 M15 12 V1 M29 12 V1 M15 22 V33 M29 22 V33" fill="none" stroke="currentColor" strokeWidth={2} />
          </svg>
        </div>
        <p className="mono whitespace-nowrap text-[clamp(0.85rem,4.4vw,1.35rem)] font-semibold lg:text-[clamp(0.85rem,1.6vw,1.35rem)]">
          {shown ? "4111 1111 1111 1111" : "•••• •••• •••• 1111"}
        </p>
        <dl className="flex gap-8 text-sm">
          {[["Name", "A. Sharma"], ["Expires", shown ? "08/29" : "••/••"], ["CVV", shown ? "123" : "•••"]].map(([k, v]) => (
            <div key={k}><dt className="text-muted-foreground">{k}</dt><dd className="mt-0.5 font-semibold">{v}</dd></div>
          ))}
        </dl>
      </div>
    </div>
  );
}

export function CardsSheet() {
  const [shown, setShown] = useState(false);

  // A revealed card hides itself again
  useEffect(() => {
    if (!shown) return;
    const hide = setTimeout(() => setShown(false), 8000);
    return () => clearTimeout(hide);
  }, [shown]);

  return (
    <Sheet id="cards" tone="orange" title="Cards and accounts">
      <div className="grid items-center gap-12 [&>*]:min-w-0 lg:grid-cols-2">
        <div>
          <Head title="Your card is ready. Its number stays hidden.">
            Keep debit cards, credit cards and bank accounts together. Numbers are masked until you ask for one.
          </Head>
          <ul data-sheet="white" className="mt-9 border">
            {[["HDFC Bank", "Savings, ending 4021"], ["State Bank of India", "Savings, ending 7788"], ["ICICI Bank", "Salary, ending 1935"]].map(([bank, account]) => (
              <li key={bank} className="flex items-center gap-3.5 border-b px-4 py-3.5 last:border-b-0">
                <Landmark aria-hidden className="tint h-5 w-5 shrink-0" />
                <span className="font-semibold">{bank}</span>
                <span className="ml-auto text-right text-sm text-muted-foreground">{account}</span>
              </li>
            ))}
          </ul>
        </div>
        <Panel
          label="Example card"
          action={
            <button type="button" aria-pressed={shown} onClick={() => setShown((v) => !v)} className="btn btn-sm">
              {shown ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              {shown ? "Hide details" : "Show details"}
            </button>
          }
        >
          <Scene3D name="cards" state={shown ? "shown" : ""} className="h-[320px] sm:h-[400px]" fallback={<FlatCard shown={shown} />} />
          <p aria-live="polite" className="sr-only">
            {shown ? "Number 4111 1111 1111 1111, expires 08/29, CVV 123" : "Card ending 1111, details hidden"}
          </p>
          <p className="border-t px-4 py-3 text-sm text-muted-foreground">A test number, not a real card. In this demo it hides again after 8 seconds.</p>
        </Panel>
      </div>
    </Sheet>
  );
}

/* ------------------------------------------------------------ S-05 */

const MONEY_IN = 82_000;
const SPENT = [
  { name: "Rent", amount: 24_000 },
  { name: "Food", amount: 11_400 },
  { name: "Travel", amount: 6_200 },
  { name: "Bills", amount: 5_400 },
  { name: "Other", amount: 3_000 },
];
const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

export function FinanceSheet() {
  const out = SPENT.reduce((sum, s) => sum + s.amount, 0);
  return (
    <Sheet id="finance" tone="white" title="Finance">
      <div className="grid items-start gap-12 [&>*]:min-w-0 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <div>
          <Head title="See where the month went.">
            Add a bank statement, PDF or CSV, and Kryptes sorts it into what came in, what went out and what is left. The
            file is read on your device.
          </Head>
          <Scene3D name="money" className="mt-6 h-[280px] md:h-[330px]" />
        </div>
        <Panel label="Example month">
          <dl className="grid grid-cols-3 border-b">
            {[["In", MONEY_IN], ["Out", out], ["Left", MONEY_IN - out]].map(([k, v]) => (
              <div key={k} className="border-r px-3 py-4 last:border-r-0 sm:px-5">
                <dt className="text-sm text-muted-foreground">{k}</dt>
                <dd className="mt-1 text-[clamp(1.15rem,3.2vw,2rem)] font-bold tracking-tight">{rupees(v as number)}</dd>
              </div>
            ))}
          </dl>
          <div className="px-4 py-5 sm:px-5">
            <h3 className="font-semibold">Money out, by category</h3>
            <ul className="mt-4 grid gap-3.5">
              {SPENT.map((s) => (
                <li key={s.name} className="grid grid-cols-[3.75rem_minmax(0,1fr)_4.75rem] items-center gap-3 text-[15px]">
                  <span>{s.name}</span>
                  <span className="h-5"><span className="block h-full rounded-r-[4px] bg-[hsl(var(--tint))]" style={{ width: `${(s.amount / SPENT[0].amount) * 100}%` }} /></span>
                  <span className="text-right font-medium tabular-nums">{rupees(s.amount)}</span>
                </li>
              ))}
            </ul>
          </div>
        </Panel>
      </div>
    </Sheet>
  );
}

/* ------------------------------------------------------------ S-06 */

const LINES = [
  ["2026-10-01", "UPI-CORNER STORE", 640],
  ["2026-10-03", "ACH D-LIC OF INDIA", 2450],
  ["2026-10-05", "UPI-METRO RECHARGE", 500],
  ["2026-10-05", "NACH-HOME LOAN EMI", 18200],
  ["2026-10-07", "SIP-INDIAN CLEARING CORP", 5000],
  ["2026-10-12", "UPI-VEGETABLES", 320],
  ["2026-10-15", "LOCKER RENT 2026-27", 3540],
] as const;
/** The same finder the vault uses, so this example cannot promise more than the product does. */
const FOUND = LINES.map(([date, text, amount]) => findRecords([{ date, text, amount: -amount * 100, category: "" }])[0]);
const NOTES = [
  { paper: "Steel cupboard, blue folder", nominee: true },
  { paper: "With the house papers", nominee: null },
  { paper: "In email", nominee: false },
  { paper: "Key in the study", nominee: true },
];

const EMERGENCY = [
  ["You print a sheet", "It holds a key that we never see. Keep it with your will or give it to someone you trust."],
  ["Your family types the key", "They need no account. You get an email the moment they ask."],
  ["The wait runs", "You chose 3 to 30 days. If you are fine, stop it with one button."],
  ["The file opens", "They can see and download what you picked for them. They cannot change anything."],
];

const PREMIUMS = [["Jul", "2026-07-03"], ["Aug", "2026-08-03"], ["Sep", "2026-09-03"], ["Oct", "2026-10-03"]];
/** Runs the vault's own check on a made-up policy, with or without the last payment. */
function checkCover(missed: boolean) {
  const at = { createdAt: "", updatedAt: "" };
  const policy: Item<"record"> = {
    ...at, id: "policy", kind: "record",
    data: { type: "insurance", name: "LIC policy", provider: "LIC", number: "", holder: "", nominee: "yes", nomineeName: "", date: "", notice: 30, paper: "", contact: "", documentId: "", notes: "", premium: 245000, every: "month" },
  };
  const paid = PREMIUMS.slice(0, missed ? -1 : undefined).map(([, date]) => ({ date, text: "ACH D-LIC OF INDIA", amount: -245000, category: "" }));
  const statement: Item<"statement"> = { ...at, id: "statement", kind: "statement", data: { name: "", txns: [...paid, { date: "2026-10-14", text: "UPI-VEGETABLES", amount: -32000, category: "" }] } };
  return watchCover([policy, statement], "2026-10-14")[0];
}

function CoverPanel() {
  const [missed, setMissed] = useState(true);
  const cover = checkCover(missed);
  const bad = cover.state === "unpaid";
  return (
    <div data-sheet="white" className="mt-6 border">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
        <h3 className="caps text-muted-foreground">3. Cover watch</h3>
        <button type="button" onClick={() => setMissed(!missed)} className="btn btn-sm btn-line">{missed ? "Pay October" : "Miss October"}</button>
      </div>
      <div className="grid gap-5 p-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-center">
        <ol className="grid grid-cols-4 border" aria-label="LIC premium of ₹2,450 a month">
          {PREMIUMS.map(([month], i) => {
            const gone = missed && i === PREMIUMS.length - 1;
            return (
              <li key={month} className={cn("border-r px-2 py-4 text-center last:border-r-0", gone ? "bg-red-50 text-red-800" : "bg-accent")}>
                <span className="caps block">{month}</span>
                {gone ? <X aria-hidden className="mx-auto my-2 h-5 w-5" /> : <Check aria-hidden className="tint mx-auto my-2 h-5 w-5" />}
                <span className="text-sm font-semibold">{gone ? "Missing" : "Paid"}</span>
              </li>
            );
          })}
        </ol>
        <div aria-live="polite">
          <h4 className={cn("font-semibold", bad && "text-red-800")}>{bad ? "No premium in October." : "This policy is paid up."}</h4>
          <p className="mt-1 text-[15px] leading-relaxed">{cover.text}</p>
        </div>
      </div>
      <p className="border-t px-4 py-4 text-sm leading-relaxed text-muted-foreground">A failed payment can quietly end a policy that a family counts on. Each time you add a statement, Kryptes checks it for every premium. It also spots payments that the bank sent back.</p>
    </div>
  );
}

export function FamilySheet() {
  const [open, setOpen] = useState(false);
  const found = FOUND.filter(Boolean);
  return (
    <Sheet id="family" tone="orange" title="Family file">
      <Head title="Find what your family should know about.">
        A premium here, an EMI there. Kryptes spots the policies, loans and savings hiding in your bank statement, on your
        device, and keeps them in one file: where the papers are, who the nominee is and when each one is due.
      </Head>
      <div className="mt-12 grid items-start gap-6 [&>*]:min-w-0 lg:grid-cols-2">
        <Panel
          label="1. Example statement"
          action={
            <button type="button" aria-pressed={open} onClick={() => setOpen(!open)} className="btn btn-sm">
              {open ? <RotateCcw className="h-4 w-4" /> : <Search className="h-4 w-4" />}{open ? "Start over" : "Find what matters"}
            </button>
          }
        >
          <ul>
            {LINES.map(([date, text, amount], i) => (
              <li key={text} className={cn("mono flex justify-between gap-4 border-b px-4 py-3 text-[13px] transition-[opacity,background-color] duration-300 last:border-b-0 motion-reduce:transition-none", open && (FOUND[i] ? "bg-accent font-semibold" : "opacity-60"))}>
                <span className="min-w-0 break-words"><span className="mr-3 hidden text-muted-foreground sm:inline">{date.slice(8)} Oct</span>{text}</span>
                <span className="shrink-0">{rupees(amount)}</span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel label="2. Family file">
          <div aria-live="polite">
            {open ? (
              <ul className="settle">
                {found.map((f, i) => (
                  <li key={f.provider} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b px-4 py-4 last:border-b-0">
                    <div>
                      <h3 className="font-semibold">{titleOf(f)}</h3>
                      <p className="text-sm text-muted-foreground">{NOTES[i].paper}</p>
                    </div>
                    {NOTES[i].nominee !== null && (
                      <span className={cn("flex items-center gap-1.5 text-sm font-semibold", !NOTES[i].nominee && "tint")}>
                        {NOTES[i].nominee ? <Check aria-hidden className="h-4 w-4" /> : <X aria-hidden className="h-4 w-4" />}{NOTES[i].nominee ? "Has a nominee" : "No nominee"}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="grid min-h-[17rem] place-items-center px-6 text-center text-muted-foreground">Empty until you look. Press the button on the statement.</p>
            )}
          </div>
          {open && <p className="border-t px-4 py-3 text-sm text-muted-foreground">Kryptes suggests the names. You add where the papers are and who the nominee is.</p>}
        </Panel>
      </div>
      <CoverPanel />
      <div data-sheet="white" className="mt-6 border">
        <h3 className="caps border-b px-4 py-3 text-muted-foreground">4. If something happens to you</h3>
        <ol className="grid sm:grid-cols-2 lg:grid-cols-4">
          {EMERGENCY.map(([title, text], i) => (
            <li key={title} className="border-b p-4 last:border-b-0 sm:[&:nth-child(n+3)]:border-b-0 sm:odd:border-r lg:border-b-0 lg:border-r lg:last:border-r-0">
              <span className="mono tint text-sm font-semibold">{i + 1}</span>
              <h4 className="mt-1 font-semibold">{title}</h4>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{text}</p>
            </li>
          ))}
        </ol>
        <p className="border-t px-4 py-4 text-sm leading-relaxed"><b>They can practise first.</b> With the sheet in hand, your family goes through every step with made-up examples. Nothing private opens, and you get an email that the sheet works.</p>
      </div>
    </Sheet>
  );
}

/* ------------------------------------------------------------ S-07 */

const ACCOUNTS = [
  { name: "Email", secret: "JBSWY3DPEHPK3PXP" },
  { name: "Work login", secret: "KRSXG5CTMVRXEZLU" },
  { name: "Bank", secret: "MFRGGZDFMZTWQ2LK" },
];

export function CodesSheet() {
  const [now, setNow] = useState(() => Date.now());
  const [codes, setCodes] = useState<string[]>([]);
  const step = Math.floor(now / 30_000);
  const left = 30 - (Math.floor(now / 1000) % 30);

  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(tick);
  }, []);
  useEffect(() => {
    let live = true;
    void Promise.all(ACCOUNTS.map((a) => totp(a.secret, step * 30_000))).then((c) => live && setCodes(c));
    return () => void (live = false);
  }, [step]);

  return (
    <Sheet id="codes" tone="white" title="2FA codes">
      <div className="grid items-center gap-12 [&>*]:min-w-0 lg:grid-cols-2">
        <Head title="The code sits beside the login.">
          Move your codes from Google Authenticator, Microsoft Authenticator, Authy or Apple Passwords, and stop hunting for
          the phone they are on.
        </Head>
        <Panel label="Example accounts, live codes">
          <div className="grid items-center gap-2 p-5 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-8">
            <svg viewBox="0 0 200 200" className="tint mx-auto w-40 sm:w-full" role="img" aria-label="Dial counting down to the next set of codes">
              {Array.from({ length: 30 }, (_, i) => (
                <path key={i} d="M100 8 V26" stroke="currentColor" strokeWidth={i < left ? 6 : 1.5} opacity={i < left ? 1 : 0.6} transform={`rotate(${i * 12} 100 100)`} />
              ))}
              <circle cx={100} cy={100} r={62} fill="none" stroke="hsl(var(--border))" />
              <text x={100} y={111} textAnchor="middle" fontSize={44} fontWeight={800} fill="currentColor">{left}</text>
              <text x={100} y={132} textAnchor="middle" fontSize={13} fill="currentColor">{left === 1 ? "second" : "seconds"}</text>
            </svg>
            <ul className="border-t">
              {ACCOUNTS.map((a, i) => (
                <li key={a.name} className="flex items-center justify-between gap-3 border-b py-4">
                  <span className="text-[15px] font-medium">{a.name}</span>
                  <span key={codes[i]} className="settle mono whitespace-nowrap text-xl font-semibold tabular-nums sm:text-2xl">
                    {codes[i] ? `${codes[i].slice(0, 3)} ${codes[i].slice(3)}` : "··· ···"}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </Panel>
      </div>
    </Sheet>
  );
}

/* ------------------------------------------------------------ S-08 */

const LINK_STATES = [
  { title: "Waiting to be opened", body: "The note is locked. The key is the part of the link after the #.", next: "Open the link" },
  { title: "Wi-Fi password: sunflower-88", body: "Opened once. The stored copy was deleted as this appeared.", next: "Open it again" },
  { title: "Nothing here any more", body: "The second visit finds nothing, whoever it is.", next: "Start over" },
];

export function SharingSheet() {
  const [state, setState] = useState(0);
  const s = LINK_STATES[state];
  return (
    <Sheet id="sharing" tone="orange" title="One-time link">
      <div className="grid gap-12 [&>*]:min-w-0 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div>
          <Head title="Send a secret that works once.">
            A password in a chat stays there for years. Send a Kryptes link instead: the first person to open it sees the
            secret, and then it is gone.
          </Head>
          <ol className="mt-9 border bg-card">
            {[
              ["You make the link", "Your browser locks the note with a fresh key."],
              ["The key stays in the link", "It sits after the #, a part browsers don't send to servers."],
              ["First visit deletes it", "If nobody opens the link, it stops working after 7 days."],
            ].map(([t, d], i) => (
              <li key={t} className="flex gap-4 border-b p-4 last:border-b-0 md:p-5">
                <Num n={i + 1} className="tint" />
                <div><h3 className="font-semibold">{t}</h3><p className="mt-1 text-[15px] leading-snug text-muted-foreground">{d}</p></div>
              </li>
            ))}
          </ol>
        </div>
        <Panel label="Example link" className="self-start">
          <div className="mono flex flex-wrap gap-y-1 border-b px-4 py-4 text-[13px] md:px-5">
            <span className={cn("break-all", state === 2 && "line-through")}>kryptes.app/share/7f3a</span>
            <span className={cn("tint break-all font-semibold", state === 2 && "line-through")}>#Qm9v-kLx2-T8dE</span>
          </div>
          <div className={cn("relative grid min-h-[17rem] place-items-center px-5 py-10 text-center", state === 2 && "tint")}>
            {state === 2 && <span aria-hidden className="hatch absolute inset-0 opacity-25" />}
            <div key={state} aria-live="polite" className="settle relative max-w-sm bg-card px-5 py-4 text-foreground">
              {state === 0 && <Lock aria-hidden className="tint mx-auto h-9 w-9" />}
              {state === 1 && <LockOpen aria-hidden className="tint mx-auto h-9 w-9" />}
              {state === 2 && <Flame aria-hidden className="tint mx-auto h-9 w-9" />}
              <h3 className="mt-4 text-xl font-bold">{s.title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{s.body}</p>
            </div>
          </div>
          <div className="border-t p-4 md:px-5">
            <button type="button" className="btn w-full" onClick={() => setState((state + 1) % 3)}>
              {state === 2 ? <RotateCcw className="h-4 w-4" /> : <ArrowRight className="h-4 w-4" />}{s.next}
            </button>
          </div>
        </Panel>
      </div>
    </Sheet>
  );
}

/* ------------------------------------------------------------ S-09 */

const LOCKS = [
  { what: "Passwords", where: "On your device", us: "No" },
  { what: "Documents", where: "On your device", us: "No" },
  { what: "One-time links", where: "On your device", us: "No" },
  { what: "Cards and bank accounts", where: "On your device", us: "No" },
  { what: "Bank statements and family file", where: "On your device", us: "No" },
  { what: "Emergency sheet", where: "On paper, with you", us: "No" },
  { what: "2FA codes", where: "On your device", us: "No" },
  { what: "Your email, item counts, file sizes and times", where: "Not locked", us: "Yes" },
];

const FAQ = [
  ["What if I forget my master password?", "Use your recovery key, which you get once when you set up the vault. We never receive either one, so if you lose both, nobody can open the vault."],
  ["What if something happens to me?", "Print an emergency sheet for your family. When someone uses it, we email you and wait the days you chose. If you do not stop it, they can see what you picked for them."],
  ["What can the sheet do on its own?", "Nothing until the wait is over. And without the sheet, we cannot open your vault either: its key is only on the paper."],
  ["Can I leave?", "Yes. Export your passwords as a file other password managers can read, or download an encrypted backup of your items."],
  ["What locks the data?", "AES-256-GCM, with a random key made on your device. That key is itself locked with your master password, through 600,000 rounds of PBKDF2."],
  ["Can I check this myself?", "Yes. The source code is public on GitHub, including every place your data is stored or sent."],
];

export const REPO = "https://github.com/Kryptes-Vault/Kryptes";

export function TrustSheet() {
  return (
    <Sheet id="trust" tone="white" title="Who can read what">
      <Head title="Who can read what, in plain words.">
        This table says where each thing is locked and whether we could open it, including the few things we can see.
      </Head>
      <div data-sheet="white" className="mt-12 border">
        <div className="hidden grid-cols-3 gap-4 border-b border-foreground px-5 py-3 sm:grid">
          {["What", "Where it is locked", "Could Kryptes read it?"].map((h) => <span key={h} className="caps text-muted-foreground">{h}</span>)}
        </div>
        <ul>
          {LOCKS.map((l) => (
            <li key={l.what} className="grid gap-x-4 gap-y-1.5 border-b px-5 py-5 last:border-b-0 sm:grid-cols-3">
              <span className="text-lg font-semibold">{l.what}</span>
              <span className="text-muted-foreground">{l.where}</span>
              <span className="tint font-semibold"><span className="font-normal text-muted-foreground sm:hidden">Could Kryptes read it? </span>{l.us}</span>
            </li>
          ))}
        </ul>
      </div>
      <dl data-sheet="white" className="mt-6 grid border-l border-t md:grid-cols-2">
        {FAQ.map(([q, a]) => (
          <div key={q} className="border-b border-r p-5 md:p-6">
            <dt className="text-lg font-semibold leading-snug">{q}</dt>
            <dd className="mt-2 max-w-[56ch] leading-relaxed text-muted-foreground">{a}</dd>
          </div>
        ))}
      </dl>
    </Sheet>
  );
}
