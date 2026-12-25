/** The family file: finding policies, loans and savings in saved statements, and the dates that matter. All on this device. */
import type { RecordData, RecordType, Txn } from "./items";
import { payeeWords, rupees } from "./statements";

/** `date` names the one date worth a reminder. `nominee` marks what a family can only claim smoothly with a nominee on it. */
export const TYPES: Record<RecordType, { label: string; date: string; nominee?: true }> = {
  insurance: { label: "Insurance", date: "Renewal date", nominee: true },
  investment: { label: "Investments", date: "Matures on", nominee: true },
  deposit: { label: "Deposits", date: "Matures on", nominee: true },
  pension: { label: "Pension and PPF", date: "Matures on", nominee: true },
  locker: { label: "Lockers", date: "Rent due on", nominee: true },
  loan: { label: "Loans and credit cards", date: "Ends on" },
  property: { label: "Property", date: "Tax due on" },
  vehicle: { label: "Vehicles", date: "Papers expire on" },
  id: { label: "IDs and licences", date: "Expires on" },
  other: { label: "Other", date: "Date to remember" },
};
export const TYPE_LIST = Object.keys(TYPES) as RecordType[];

/* ---------- finding ---------- */

/** First match wins, so names that contain another name come first: LIC Housing is a loan, LIC MF is an investment. */
const PAID: [RecordType, RegExp, string?][] = [
  ["loan", /\blic (housing|hfl)|\blichfl/, "LIC Housing Finance"],
  ["investment", /\blic (mf|mutual)/, "LIC Mutual Fund"],
  ["insurance", /pmjjby|jeevan jyoti/, "PMJJBY life cover"],
  ["insurance", /pmsby|suraksha bima/, "PMSBY accident cover"],
  ["insurance", /\blic\b|life insurance corp/, "LIC"],
  ["insurance", /hdfc (standard )?life/, "HDFC Life"],
  ["insurance", /hdfc ergo/, "HDFC ERGO"],
  ["insurance", /icici pru(dential)? (life|ins)|iciciprulife/, "ICICI Prudential Life"],
  ["insurance", /icici lombard/, "ICICI Lombard"],
  ["insurance", /sbi life/, "SBI Life"],
  ["insurance", /sbi general/, "SBI General"],
  ["insurance", /max life/, "Axis Max Life"],
  ["insurance", /tata aia/, "Tata AIA"],
  ["insurance", /tata aig/, "Tata AIG"],
  ["insurance", /bajaj (allianz|life|general)/, "Bajaj insurance"],
  ["insurance", /star health/, "Star Health"],
  ["insurance", /(niva|max) bupa/, "Niva Bupa"],
  ["insurance", /care health/, "Care Health"],
  ["insurance", /\backo\b/, "ACKO"],
  ["insurance", /digit (general|ins)|go ?digit/, "Digit"],
  ["insurance", /policy ?bazaar/, "Policybazaar"],
  ["insurance", /insurance|\bassurance\b/],
  ["pension", /atal pension|\bapy\b/, "Atal Pension Yojana"],
  ["pension", /\bnps\b|nsdl cra|national pension/, "NPS"],
  ["pension", /\bppf\b|public provident/, "PPF"],
  ["pension", /sukanya|\bssy\b/, "Sukanya Samriddhi"],
  ["locker", /\blocker/, "Bank locker"],
  ["loan", /bajaj fin/, "Bajaj Finance"],
  ["loan", /credit card|\bcc (bill|payment|pymt)|\bcred club\b/, "Credit card"],
  ["loan", /home credit|\bhdb fin|tata capital|muthoot|manappuram|cholamandalam|\bemi\b|\bloan\b|housing fin|home fin/],
  ["deposit", /recurring dep|\brd (inst|a ?c|no|through)/, "Recurring deposit"],
  ["deposit", /\bfd\b|fixed deposit|term deposit/, "Fixed deposit"],
  ["investment", /zerodha/, "Zerodha"],
  ["investment", /groww/, "Groww"],
  ["investment", /upstox/, "Upstox"],
  ["investment", /angel ?one/, "Angel One"],
  ["investment", /kuvera/, "Kuvera"],
  ["investment", /ind ?money/, "INDmoney"],
  ["investment", /sovereign gold|\bsgb\b/, "Sovereign Gold Bonds"],
  ["investment", /camspay|bse star|nse clearing|\biccl\b|indian clearing/, "Mutual funds"],
  ["investment", /mutual fund|\bsip\b|\bmf\b/],
  ["property", /property tax|house tax/, "Property tax"],
];
/** Money coming in can also point at something a family may not know about. */
const RECEIVED: [RecordType, RegExp, string?][] = [
  ["deposit", /\b(fd|td) int|int(erest)? (on|paid|from|for) (fd|td)|fixed deposit/, "Fixed deposit"],
  ["investment", /dividend|\bdiv\b/],
];
const NOISE = new Set("ach nach ecs si emi sip mf loan div dividend final interim int interest mutual fund insurance premium instalment installment auto autopay mandate bill chq cheque of the a c d".split(" "));

/** For payments that name no company */
const UNNAMED: Partial<Record<RecordType, string>> = { insurance: "Insurance", investment: "Investments", loan: "Loan" };

/** Those with a vowel, which would otherwise be read as words */
const ACRONYMS = new Set(["sbi", "icici", "idfc", "idbi", "iifl", "uti", "itc", "ioc", "iob", "uco", "au"]);

const nameIn = (text: string) =>
  payeeWords(text)
    .filter((w) => w.length > 1 && !NOISE.has(w))
    .slice(0, 3)
    .map((w) => (!/[aeiouy]/.test(w) || ACRONYMS.has(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)))
    .join(" ");

export type Every = "month" | "quarter" | "half-year" | "year" | "";
export type Found = { type: RecordType; provider: string; amount: number; times: number; last: string; every: Every; incoming: boolean };

export const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;
export const near = (a: number, b: number) => Math.abs(a - b) <= 0.1 * Math.max(a, b);

export function rhythm(dates: string[]): Every {
  const days = [...new Set(dates)].sort().map(day);
  const gaps = days.slice(1).map((d, i) => d - days[i]).sort((a, b) => a - b);
  const gap = gaps[gaps.length >> 1] ?? 0;
  return gap >= 25 && gap <= 35 ? "month" : gap >= 80 && gap <= 100 ? "quarter" : gap >= 170 && gap <= 195 ? "half-year" : gap >= 350 && gap <= 380 ? "year" : "";
}

/** One company can hold two policies or two loans, told apart by what each costs. Card bills and share purchases vary, so those stay together. */
const splits = (type: RecordType, provider: string) => type === "insurance" || (type === "loan" && provider !== "Credit card");

function apart(txns: Txn[], type: RecordType): Txn[][] {
  const groups: Txn[][] = [];
  for (const t of [...txns].sort((a, b) => Math.abs(a.amount) - Math.abs(b.amount))) {
    const last = groups.at(-1);
    if (last && near(Math.abs(last.at(-1)!.amount), Math.abs(t.amount))) last.push(t);
    else groups.push([t]);
  }
  if (type === "insurance") return groups;
  // A single odd repayment is a part payment or a fee, not another loan
  const steady = groups.filter((g) => g.length > 1);
  return steady.length ? steady : [txns];
}

const plainText = (text: string) => text.toLowerCase().replace(/[_/|*.:-]+/g, " ").replace(/\s+/g, " ");

/** The insurer as Kryptes names it, from what someone typed: "Lic of India" and "LIC" are one. */
export function insurerIn(text: string) {
  const hit = PAID.find(([, re]) => re.test(plainText(text)));
  return hit?.[0] === "insurance" && hit[2] ? hit[2] : nameIn(text);
}

/** What a payment is for, or null for everyday spending. */
export function recognise(t: Txn): { type: RecordType; provider: string } | null {
  const text = plainText(t.text);
  if (BOUNCE_FEE.test(text)) return null;
  const hit = (t.amount < 0 ? PAID : RECEIVED).find(([, re]) => re.test(text));
  if (!hit) return null;
  const [type, , brand] = hit;
  return { type, provider: brand ?? (nameIn(t.text) || UNNAMED[type] || TYPES[type].label) };
}

const SENT_BACK = /\b(rtn|rtnd|ret|return(ed)?|rev|reversal|reversed|bounced?|unpaid|dishonou?red)\b/;
/** What banks print when they charge for a failed automatic payment: "NACH RTN CHRG", "ECS RETURN CHARGES", "NACH BOUNCE FEE". */
const BOUNCE_FEE = /\b(rtn|return|returned|bounced?|dishonou?r)\b.*\b(ch(ar)?ges?|chrgs?|chgs?|chg|fees?|penalty)\b/;
export const isBounceFee = (t: Txn) => t.amount < 0 && BOUNCE_FEE.test(plainText(t.text));

/** Payments the bank sent back: the same amount returned within 10 days, by name or marked as a return. */
export function returnedPayments(txns: Txn[]): Map<Txn, string> {
  const back = new Map<Txn, string>();
  const credits = txns.filter((t) => t.amount > 0).sort((a, b) => a.date.localeCompare(b.date));
  if (!credits.length) return back;
  const paid = txns.filter((t) => t.amount < 0).sort((a, b) => b.date.localeCompare(a.date));
  for (const c of credits) {
    const by = recognise({ ...c, amount: -c.amount });
    const marked = SENT_BACK.test(plainText(c.text));
    if (!by && !marked) continue;
    const of = paid.find((p) => {
      const gap = day(c.date) - day(p.date);
      if (p.amount !== -c.amount || gap < 0 || gap > 10 || back.has(p)) return false;
      const what = recognise(p);
      return !!what && (by ? by.type === what.type && by.provider === what.provider : marked);
    });
    if (of) back.set(of, c.date);
  }
  return back;
}

export function findRecords(all: Txn[]): Found[] {
  const back = returnedPayments(all);
  const txns = all.filter((t) => !back.has(t));
  const groups = new Map<string, { type: RecordType; provider: string; txns: Txn[] }>();
  for (const t of txns) {
    const hit = recognise(t);
    if (!hit) continue;
    const { type, provider } = hit;
    const key = `${type}|${provider}|${t.amount > 0}`;
    const g = groups.get(key) ?? { type, provider, txns: [] };
    g.txns.push(t);
    groups.set(key, g);
  }
  return [...groups.values()]
    .flatMap(({ type, provider, txns }) =>
      (splits(type, provider) ? apart(txns, type) : [txns]).map((list) => {
        const last = list.reduce((a, b) => (b.date > a.date ? b : a));
        return { type, provider, amount: Math.abs(last.amount), times: list.length, last: last.date, every: rhythm(list.map((t) => t.date)), incoming: last.amount > 0 };
      }),
    )
    .sort((a, b) => TYPE_LIST.indexOf(a.type) - TYPE_LIST.indexOf(b.type) || b.amount - a.amount);
}

export type Source = { type: RecordType; provider: string; amount: number };
export const sourceOf = ({ type, provider, amount }: Found): Source => ({ type, provider, amount });
/** Whether a saved source is this finding. Interest from a deposit and the deposit itself count as one thing. */
export const isSource = (s: Source | undefined, f: Found) =>
  !!s && s.type === f.type && s.provider === f.provider && (!splits(f.type, f.provider) || near(s.amount, f.amount));

/** Leaves out what is already in the file and what the person said to ignore. */
export function newFindings(found: Found[], records: RecordData[], ignored: Source[]) {
  // A premium that changed was confirmed for this policy, so its old and new amounts are both known
  const known = [...records.flatMap((r) => (r.source ? [r.source, ...(r.premium ? [{ ...r.source, amount: r.premium }] : [])] : [])), ...ignored];
  const seen = new Set<string>();
  return found.filter((f) => {
    if (known.some((s) => isSource(s, f))) return false;
    // A deposit seen both going out and paying interest is listed once
    const key = `${f.type}|${f.provider}|${splits(f.type, f.provider) ? f.amount : ""}`;
    return !seen.has(key) && !!seen.add(key);
  });
}

const KIND_WORD: Partial<Record<RecordType, string>> = { insurance: "policy", investment: "investments", loan: "loan" };
/** "LIC policy" reads better than "LIC", but "Fixed deposit" needs nothing added. */
export function titleOf({ type, provider }: Found) {
  const word = KIND_WORD[type];
  return !word || /(cover|card|bonds|insurance|funds?|investments|loan)$/i.test(provider) ? provider : `${provider} ${word}`;
}

export const showDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const describe = (f: Found) =>
  `${rupees(f.amount)} ${f.incoming ? "received" : "paid"}${f.every ? ` every ${f.every}` : ""}${f.times > 1 ? `, ${f.times} times` : ""}. Last on ${showDate(f.last)}.`;

/* ---------- dates ---------- */

export function today(now = new Date()) {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}
export const daysUntil = (iso: string, from: string) => day(iso) - day(from);

/** A card works until the last day of the month printed on it. */
export function cardEnds(expiry: string) {
  const m = /^(\d\d)\/(\d\d)$/.exec(expiry);
  return m && +m[1] >= 1 && +m[1] <= 12 ? new Date(Date.UTC(2000 + +m[2], +m[1], 0)).toISOString().slice(0, 10) : "";
}

/* ---------- calendar ---------- */

export type Dated = { id: string; title: string; date: string; notice: number };

/** iCalendar (RFC 5545). The same id each time, so importing again updates an event instead of repeating it. */
export function calendar(dates: Dated[], now = new Date()): string {
  const esc = (s: string) => s.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");
  const fold = (line: string) => {
    const enc = new TextEncoder();
    let out = "";
    let size = 0;
    for (const c of line) {
      const n = enc.encode(c).length;
      if (size + n > 74) {
        out += "\r\n ";
        size = 1;
      }
      out += c;
      size += n;
    }
    return out;
  };
  const plain = (iso: string) => iso.replace(/-/g, "");
  const after = (iso: string) => new Date((day(iso) + 1) * 86_400_000).toISOString().slice(0, 10);
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, "");
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Kryptes//Family file//EN",
    ...dates.flatMap((d) => [
      "BEGIN:VEVENT", `UID:${d.id}@kryptes`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${plain(d.date)}`, `DTEND;VALUE=DATE:${plain(after(d.date))}`, `SUMMARY:${esc(d.title)}`,
      "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(d.title)}`, `TRIGGER:-P${d.notice}D`, "END:VALARM", "END:VEVENT",
    ]),
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

const premiumText = (d: RecordData) => (d.type === "insurance" && d.premium ? `${rupees(d.premium)}${d.every === "once" ? ", paid once" : d.every ? ` every ${d.every}` : ""}` : "");

export const recordFields = (d: RecordData) =>
  Object.entries({
    "Company or office": d.provider, Number: d.number, "In the name of": d.holder, Premium: premiumText(d), Nominee: d.nominee === "yes" ? d.nomineeName || "Yes" : d.nominee === "no" ? "None" : "",
    [TYPES[d.type].date]: d.date && showDate(d.date), "Original papers": d.paper, "Who to call": d.contact, Notes: d.notes,
  })
    .filter(([, v]) => v)
    .map(([label, value]) => ({ label, value }));
