/** Bank statements: reading CSV and PDF files, sorting spending into categories, and adding it up. All on this device. */
import { readCsv } from "./csv";
import type { Txn } from "./items";

export const SPEND_CATEGORIES = [
  "Food", "Groceries", "Shopping", "Travel", "Fuel", "Bills", "Rent", "Subscriptions", "Health", "Education", "Investments", "Loans", "Transfers", "Cash", "Fees", "Other",
];
export const INCOME = "Income";

/** Insurance companies as banks print them, with the name Kryptes shows. The family file and the categories both use this list. */
export const INSURERS: [RegExp, string?][] = [
  [/pmjjby|jeevan jyoti/, "PMJJBY life cover"],
  [/pmsby|suraksha bima/, "PMSBY accident cover"],
  [/\blic\b|life insurance corp/, "LIC"],
  [/hdfc (standard )?life/, "HDFC Life"],
  [/hdfc ergo/, "HDFC ERGO"],
  [/icici pru(dential)? (life|ins)|iciciprulife/, "ICICI Prudential Life"],
  [/icici lombard/, "ICICI Lombard"],
  [/sbi life/, "SBI Life"],
  [/sbi general/, "SBI General"],
  [/max life\b/, "Axis Max Life"],
  [/tata aia/, "Tata AIA"],
  [/tata aig/, "Tata AIG"],
  [/bajaj (allianz|life|general)/, "Bajaj insurance"],
  [/star health/, "Star Health"],
  [/(niva|max) bupa/, "Niva Bupa"],
  [/care health/, "Care Health"],
  [/\backo\b/, "ACKO"],
  [/digit (general|ins)|go ?digit/, "Digit"],
  [/policy ?bazaar/, "Policybazaar"],
  [/insurance|\bassurance\b/],
];
/** What banks print when they charge for a failed automatic payment: "NACH RTN CHRG", "ECS RETURN CHARGES", "NACH BOUNCE FEE". */
export const BOUNCE_FEE = /\b(rtn|return|returned|bounced?|dishonou?r)\b.*\b(ch(ar)?ges?|chrgs?|chgs?|chg|fees?|penalty)\b/;

/** First match wins, so the specific lists come before the broad ones. */
const RULES: [string, RegExp][] = [
  ["Fees", BOUNCE_FEE],
  ["Groceries", /blinkit|zepto|instamart|bigbasket|big basket|dmart|d-mart|jiomart|grocer|kirana|supermarket|reliance fresh|spencer|more retail|dunzo/],
  ["Food", /swiggy|zomato|restaurant|cafe|coffee|starbucks|domino|pizza|mcdonald|kfc|burger|eatery|dhaba|biryani|bakery|food/],
  ["Subscriptions", /netflix|spotify|prime video|amazon prime|hotstar|jiocinema|youtube|apple\.com|icloud|google one|google play|sony ?liv|zee5|audible|adobe|openai|chatgpt|canva|subscription/],
  ["Fuel", /petrol|fuel|hpcl|bpcl|iocl|indian ?oil|bharat petroleum|hindustan petroleum|shell /],
  ["Travel", /uber|\bola\b|olacabs|rapido|irctc|railway|metro|indigo|air india|vistara|akasa|spicejet|makemytrip|goibibo|cleartrip|redbus|oyo|airbnb|hotel|fastag|toll|parking/],
  ["Health", /apollo|pharmacy|pharmeasy|1mg|netmeds|hospital|clinic|medical|diagnostic|lab\b|practo|doctor|gym|cult\.?fit/],
  ["Education", /school|college|university|tuition|udemy|coursera|byju|unacademy|exam fee|course/],
  ["Investments", /zerodha|groww|upstox|kite|mutual fund|\blic mf\b|\bsip\b|\bnps\b|\bppf\b|smallcase|kuvera|indmoney|coin by|\bfd\b|fixed deposit|nse clearing|iccl/],
  ["Loans", /\bemi\b|loan|bajaj fin|home credit|\blic (housing|hfl)|\blichfl|\bcred\b|credit card|cc payment|card payment|autopay cc/],
  ...INSURERS.map(([re]): [string, RegExp] => ["Bills", re]),
  ["Rent", /\brent\b|nobroker|landlord|maintenance|society/],
  ["Bills", /electric|bescom|tata power|adani|torrent|bses|water bill|gas bill|indane|broadband|airtel|\bjio\b|vodafone|\bvi\b|bsnl|act fiber|recharge|billdesk|bill ?pay|dth|tata play|postpaid/],
  ["Shopping", /amazon|flipkart|myntra|ajio|meesho|nykaa|snapdeal|tata ?cliq|croma|reliance digital|decathlon|ikea|zara|h&m|lifestyle|westside|pantaloons|mall|store/],
  ["Cash", /\batm\b|cash wdl|cash withdrawal|\batw\b|\bnwd\b|\beaw\b/],
  ["Fees", /charge|\bfee\b|\bgst\b|penalty|sms chrg|amc\b/],
  // NACH only means that it was taken automatically, so it says "loan" when nothing else is known
  ["Loans", /\bnach\b/],
  ["Transfers", /\bupi\b|\bneft\b|\bimps\b|\brtgs\b|transfer|\btrf\b/],
];

export const payeeWords = (text: string) =>
  text
    .toLowerCase()
    .replace(/\b(upi|pos|neft|imps|rtgs|ach|nach|ecom|pay|payment|paid|to|from|by|dr|cr|debit|credit|p2m|p2a|ref|no|txn|india|ltd|limited|pvt|private)\b/g, " ")
    .replace(/\S*[@\d]\S*/g, " ")
    .replace(/[^a-z&. ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ");

/** The part of a description that stays the same between payments to one place. */
export const payee = (text: string) => payeeWords(text).slice(0, 3).join(" ");

export function categorise(text: string, amount: number, rules: Record<string, string> = {}) {
  const own = rules[payee(text)];
  if (own) return own;
  if (amount > 0) return INCOME;
  const t = text.toLowerCase().replace(/[_/|*-]+/g, " ").replace(/\s+/g, " ");
  return RULES.find(([, re]) => re.test(t))?.[0] ?? "Other";
}

/* ---------- reading ---------- */

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DATE = /(\d{4})-(\d{1,2})-(\d{1,2})|(\d{1,2})[-/. ](\d{1,2}|[a-z]{3,9})[-/., ]+(\d{4}|\d{2})(?!\d)/i;

/** ISO date. Day comes first unless `monthFirst`, which is only set when the file proves it. */
function readDate(s: string, monthFirst = false): string | null {
  const m = DATE.exec(s);
  if (!m) return null;
  let [y, mo, d] = m[1] ? [+m[1], +m[2], +m[3]] : [+m[6], 0, +m[4]];
  if (!m[1]) {
    mo = /\d/.test(m[5]) ? +m[5] : MONTHS.indexOf(m[5].slice(0, 3).toLowerCase()) + 1;
    if (monthFirst && /\d/.test(m[5])) [d, mo] = [mo, d];
    if (y < 100) y += 2000;
  }
  const date = new Date(Date.UTC(y, mo - 1, d));
  return y > 1990 && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d ? date.toISOString().slice(0, 10) : null;
}

/** Signed paise, or null when the cell is not an amount. */
function readAmount(s: string): number | null {
  const m = /^\(?\s*(?:₹|rs\.?|inr)?\s*([+-]?)\s*(?:₹|rs\.?|inr)?\s*([\d,]*\d(?:\.\d{1,2})?|\.\d{1,2})\s*(cr|dr|c|d)?\.?\s*\)?$/i.exec(s.trim());
  if (!m) return null;
  const n = Math.round(parseFloat(m[2].replace(/,/g, "")) * 100);
  const out = m[1] === "-" || /^d/i.test(m[3] ?? "") || /^\(.*\)$/.test(s.trim());
  return out ? -n : n;
}

type Raw = { date: string; text: string; amount: number };
const HEAD = {
  date: /^(txn|transaction|tran|trans|posting|post)?\.? ?date/i,
  anyDate: /date/i,
  text: /narration|description|particular|details|remark|payee|merchant|transaction info/i,
  debit: /withdraw|debit|\bdr\b|paid out|money out/i,
  credit: /deposit|credit|\bcr\b|paid in|money in/i,
  amount: /amount|\bamt\b/i,
  type: /^(cr ?\/? ?dr|dr ?\/? ?cr|type|debit ?\/ ?credit|transaction type|txn type|cr\/dr)\.?$/i,
};

export function readCsvStatement(text: string): Raw[] {
  const rows = readCsv(text);
  // Banks print the account holder and address first, so find the heading row instead of assuming it is line one.
  const at = rows.findIndex((r) => r.some((c) => HEAD.anyDate.test(c)) && r.some((c) => HEAD.debit.test(c) || HEAD.credit.test(c) || HEAD.amount.test(c)));
  if (at < 0) throw new Error("No transaction table was found. The file needs a date column and an amount, or debit and credit columns.");
  const head = rows[at];
  const col = (re: RegExp, not?: RegExp) => head.findIndex((c) => re.test(c.trim()) && !(not && not.test(c.trim())));
  const type = col(HEAD.type);
  const date = Math.max(col(HEAD.date), 0) || Math.max(col(HEAD.anyDate), 0);
  const debit = col(HEAD.debit, /\/|balance/i);
  const credit = col(HEAD.credit, /\/|balance/i);
  const amount = col(HEAD.amount, /balance/i);
  let desc = col(HEAD.text);
  if (desc < 0) desc = head.findIndex((_, i) => ![date, debit, credit, amount, type].includes(i));

  const body = rows.slice(at + 1);
  const parts = body.map((r) => /^(\d{1,2})[-/.](\d{1,2})[-/.]\d{2,4}/.exec(r[date] ?? "")).filter(Boolean) as RegExpExecArray[];
  const monthFirst = parts.some((p) => +p[2] > 12) && !parts.some((p) => +p[1] > 12);

  const out: Raw[] = [];
  for (const r of body) {
    const when = readDate(r[date] ?? "", monthFirst);
    if (!when) continue;
    let paise: number | null = null;
    if (debit >= 0 && credit >= 0 && debit !== credit) {
      const d = readAmount(r[debit] ?? "");
      const c = readAmount(r[credit] ?? "");
      paise = d ? -Math.abs(d) : c ? Math.abs(c) : null;
    } else {
      const c = amount >= 0 ? amount : debit >= 0 ? debit : credit;
      paise = readAmount(r[c] ?? "");
      const kind = type >= 0 ? r[type] : "";
      if (paise !== null && kind) paise = /^\s*(d|w)/i.test(kind) ? -Math.abs(paise) : Math.abs(paise);
    }
    if (paise) out.push({ date: when, text: (r[desc] ?? "").replace(/\s+/g, " ") || "No description", amount: paise });
  }
  if (!out.length) throw new Error("The table was found, but no transactions could be read from it.");
  return out;
}

export type PdfWord = { x: number; right: number; y: number; text: string; page: number };

/** Rebuilds lines from positioned words, then works out money in or out from the running balance. */
export function readPdfStatement(words: PdfWord[]): Raw[] {
  const lines: PdfWord[][] = [];
  for (const w of [...words].sort((a, b) => a.page - b.page || b.y - a.y || a.x - b.x)) {
    const last = lines.at(-1);
    if (last && last[0].page === w.page && Math.abs(last[0].y - w.y) < 3) last.push(w);
    else lines.push([w]);
  }
  type Draft = Raw & { right: number; signed: boolean; balance: number | null };
  const drafts: Draft[] = [];
  let opening: number | null = null;
  let open: Draft | null = null;
  for (const line of lines) {
    line.sort((a, b) => a.x - b.x);
    const text = line.map((w) => w.text).join(" ").replace(/\s+/g, " ").trim();
    const tail = /((?:₹|rs\.?|inr)?\s*-?[\d,]+\.\d{2}(?:\s*\(?(?:cr|dr)\)?)?)/gi;
    const amounts = [...text.matchAll(tail)].map((m) => ({ raw: m[1], at: m.index! }));
    const when = /^\W*(\d+\s+)?/.exec(text) && readDate(text.slice(0, 24));
    if (/opening balance|balance b\/?f|brought forward/i.test(text)) {
      if (amounts.length) opening = Math.abs(readAmount(amounts.at(-1)!.raw.replace(/[()]/g, "")) ?? 0);
      open = null;
      continue;
    }
    if (/closing balance|statement summary|page \d+ of|total /i.test(text)) {
      open = null;
      continue;
    }
    if (when && amounts.length) {
      const nums = amounts.map((a) => readAmount(a.raw.replace(/[()]/g, "")) ?? 0);
      // Some layouts print 0.00 in the unused column
      const spent = nums.slice(0, Math.max(1, nums.length - 1));
      const at = Math.max(0, spent.findIndex((n) => n !== 0));
      const raw = amounts[at].raw;
      const word = line.find((w) => w.text.includes(raw.trim().split(/\s/)[0])) ?? line.at(-1)!;
      const dates = new RegExp(DATE.source, "gi");
      open = {
        date: when,
        text: text.slice(0, amounts[0].at).replace(dates, " ").replace(/^\W+/, "").replace(/\s+/g, " ").trim(),
        amount: Math.abs(nums[at]) * (/dr/i.test(raw) || nums[at] < 0 ? -1 : 1),
        signed: /cr|dr|-/i.test(raw),
        right: word.right,
        balance: nums.length > 1 ? Math.abs(nums.at(-1)!) : null,
      };
      if (open.amount) drafts.push(open);
    } else if (open && !amounts.length && !when && text.length < 90 && open.text.length < 160) {
      open.text = `${open.text} ${text}`.trim();
    } else open = null;
  }
  if (!drafts.length) throw new Error("No transactions could be read from this PDF. If it is a scan, download the CSV version from your bank instead.");

  // The balance before a row is the row above it, or below it in newest-first statements.
  const fits = (step: number) =>
    drafts.filter((d, i) => d.balance !== null && drafts[i - step]?.balance != null && Math.abs(d.balance - drafts[i - step].balance!) === Math.abs(d.amount)).length;
  const step = fits(1) >= fits(-1) ? 1 : -1;
  drafts.forEach((d, i) => {
    if (d.signed || d.balance === null) return;
    const before = drafts[i - step]?.balance ?? (step === 1 && i === 0 ? opening : null);
    if (before !== null && before !== undefined && Math.abs(d.balance - before) === Math.abs(d.amount)) {
      d.amount = d.balance - before;
      d.signed = true;
    }
  });
  // What is left takes the direction of the nearest amount column. Without any clue, a lone amount is a payment.
  const known = drafts.filter((d) => d.signed);
  for (const d of drafts) {
    if (d.signed) continue;
    const near = known.reduce<Draft | null>((a, b) => (!a || Math.abs(b.right - d.right) < Math.abs(a.right - d.right) ? b : a), null);
    d.amount = Math.abs(d.amount) * (near && Math.abs(near.right - d.right) < 12 ? Math.sign(near.amount) : -1);
  }
  return drafts.map(({ date, text, amount }) => ({ date, text: text || "No description", amount }));
}

export const withCategories = (raw: Raw[], rules: Record<string, string>): Txn[] =>
  raw.map((t) => ({ ...t, category: categorise(t.text, t.amount, rules) }));

/** Overlapping statements repeat rows. Two equal payments on one day inside one file are both real, so compare counts. */
export function dropRepeats(incoming: Txn[], existing: Txn[]) {
  const id = (t: Txn) => `${t.date}|${t.amount}|${t.text.toLowerCase().replace(/\W/g, "")}`;
  const have = new Map<string, number>();
  for (const t of existing) have.set(id(t), (have.get(id(t)) ?? 0) + 1);
  return incoming.filter((t) => {
    const n = have.get(id(t)) ?? 0;
    if (n) have.set(id(t), n - 1);
    return !n;
  });
}

/* ---------- adding up ---------- */

export type Month = { month: string; income: number; spent: number; byCategory: Record<string, number> };

/** Moving money into investments or between accounts still leaves this account, so it counts as money out. `skip` holds payments that came back. */
export function byMonth(txns: Txn[], skip: Set<Txn> = new Set()): Month[] {
  const map = new Map<string, Month>();
  for (const t of txns) {
    const key = t.date.slice(0, 7);
    const m = map.get(key) ?? { month: key, income: 0, spent: 0, byCategory: {} };
    if (skip.has(t)) {
      // Nothing was paid and nothing was earned, but the month still has transactions to show
    } else if (t.amount > 0) m.income += t.amount;
    else {
      m.spent -= t.amount;
      m.byCategory[t.category] = (m.byCategory[t.category] ?? 0) - t.amount;
    }
    map.set(key, m);
  }
  return [...map.values()].sort((a, b) => a.month.localeCompare(b.month));
}

export const rupees = (paise: number, exact = false) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: exact ? 2 : 0, maximumFractionDigits: exact ? 2 : 0 }).format(paise / 100);
export const monthName = (m: string, style: "long" | "short" = "long") =>
  new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: style, year: style === "long" ? "numeric" : "2-digit", timeZone: "UTC" });

/** Plain facts about one month. Each says exactly what was counted. */
export function insights(months: Month[], month: string, txns: Txn[], skip: Set<Txn> = new Set()): string[] {
  const i = months.findIndex((m) => m.month === month);
  if (i < 0) return [];
  const now = months[i];
  const prev = months[i - 1];
  const out: string[] = [];
  const saved = now.income - now.spent;
  out.push(saved >= 0 ? `You kept ${rupees(saved)} of the ${rupees(now.income)} that came in.` : `${rupees(-saved)} more went out than came in.`);
  if (prev) {
    const moves = Object.keys({ ...now.byCategory, ...prev.byCategory })
      .map((c) => ({ c, diff: (now.byCategory[c] ?? 0) - (prev.byCategory[c] ?? 0) }))
      .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
    if (moves[0]?.diff) out.push(`${moves[0].c} changed the most: ${rupees(Math.abs(moves[0].diff))} ${moves[0].diff > 0 ? "more" : "less"} than in ${monthName(prev.month)}.`);
  }
  const big = txns.filter((t) => t.date.startsWith(month) && t.amount < 0 && !skip.has(t)).sort((a, b) => a.amount - b.amount)[0];
  if (big) out.push(`The largest payment was ${rupees(-big.amount)}: ${big.text.slice(0, 60)}.`);
  if (now.byCategory.Subscriptions) out.push(`Subscriptions took ${rupees(now.byCategory.Subscriptions)}.`);
  const sentBack = [...skip].filter((t) => t.date.startsWith(month) && t.amount > 0).reduce((s, t) => s + t.amount, 0);
  if (sentBack) out.push(`${rupees(sentBack)} came back from payments that failed or were returned, so it is not counted as money in or out.`);
  return out;
}
