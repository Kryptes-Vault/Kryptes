/** Cover watch: whether each insurance premium was really paid, read from the saved statements. All on this device. */
import { day, type Every, insurerIn, isBounceFee, near, recognise, returnedPayments, rhythm, showDate, today } from "./family";
import { type Item, ofKind, type Txn } from "./items";
import { rupees } from "./statements";

type Steady = Exclude<Every, "">;
const MONTHS: Record<Steady, number> = { month: 1, quarter: 3, "half-year": 6, year: 12 };
/** How many days before its due date a payment still counts for it */
const EARLY: Record<Steady, number> = { month: 7, quarter: 20, "half-year": 30, year: 45 };
/** Holidays and slow banks move a payment by a few days, so nothing is called missing before this many days */
const wait = (every: Steady) => (every === "month" ? 5 : 10);
/** The extra days that life and health policies in India usually give. Vehicle insurance gives none. */
export const graceDays = (every: Steady) => (every === "month" ? 15 : 30);

/**
 * ok: nothing to do. due: expected soon. unpaid: the statements cover the due date and no payment is there. returned: the bank sent it back.
 * changed: the company got a different amount. unseen: no statement covers the due date. unknown: not enough is known. once: nothing more is due.
 */
export type Cover = {
  item: Item<"record">; state: "ok" | "due" | "unpaid" | "returned" | "changed" | "unseen" | "unknown" | "once";
  text: string; every: Every | "once"; due: string; last: string; other?: { date: string; amount: number };
};

export const plusDays = (iso: string, n: number) => new Date((day(iso) + n) * 86_400_000).toISOString().slice(0, 10);
/** The 31st becomes the last day of a shorter month. */
function plusMonths(iso: string, n: number) {
  const [y, m, d] = iso.split("-").map(Number);
  const end = new Date(Date.UTC(y, m + n, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, end))).toISOString().slice(0, 10);
}

/** Follows the payments one by one, so one late payment does not push every later due date back. */
function nextDue(paid: string[], every: Steady) {
  const step = MONTHS[every];
  let from = paid[0];
  let n = step;
  for (const p of paid.slice(1)) {
    while (day(plusMonths(from, n)) <= day(p) + EARLY[every]) n += step;
    if (plusMonths(p, step) < plusMonths(from, n)) [from, n] = [p, step];
  }
  return plusMonths(from, n);
}

/** Two policies with the same premium at the same company: each payment goes to the one it follows on from. */
function streams(dates: string[], every: Steady) {
  const out: string[][] = [];
  for (const d of dates) {
    const own = out.find((s) => {
      const late = day(d) - day(nextDue(s, every));
      return late >= -EARLY[every] && late <= graceDays(every);
    });
    if (own) own.push(d);
    else out.push([d]);
  }
  return out;
}

type Span = { from: string; to: string; txns: Set<Txn> };
/**
 * The last day the statements cover without a gap, or "" when they do not reach `from`. Repeated rows are left out when a statement is added,
 * so two that still overlap are from different accounts, and only the account that pays the premium says anything about it.
 */
function coveredTo(spans: Span[], paid: Set<Txn>, from: string) {
  const payers = spans.filter((s) => [...paid].some((t) => s.txns.has(t)));
  const overlap = (a: Span, b: Span) => Math.min(day(a.to), day(b.to)) - Math.max(day(a.from), day(b.from)) > 3;
  const ours = spans.filter((s) => payers.includes(s) || !payers.some((p) => overlap(p, s))).sort((a, b) => a.from.localeCompare(b.from));
  // Quiet weeks between two monthly files are normal; a whole month without a file is not
  const QUIET = 20;
  let end = "";
  for (const s of ours) {
    const joins = end ? day(s.from) <= day(end) + QUIET : day(s.from) <= day(from) + 3 && day(s.to) >= day(from) - QUIET;
    if (joins && s.to > end) end = s.to;
  }
  return end;
}

export function watchCover(items: Item[], now = today()): Cover[] {
  const policies = ofKind(items, "record").filter((r) => r.data.type === "insurance");
  if (!policies.length) return [];
  const statements = ofKind(items, "statement").filter((s) => s.data.txns.length);
  const txns = statements.flatMap((s) => s.data.txns).sort((a, b) => a.date.localeCompare(b.date));
  const spans = statements.map((s): Span => {
    const dates = s.data.txns.map((t) => t.date).sort();
    return { from: dates[0], to: dates.at(-1)!, txns: new Set(s.data.txns) };
  });
  const back = returnedPayments(txns);
  const byCompany = new Map<string, Txn[]>();
  for (const t of txns) {
    const hit = t.amount < 0 ? recognise(t) : null;
    if (hit?.type === "insurance") byCompany.set(hit.provider, [...(byCompany.get(hit.provider) ?? []), t]);
  }
  const known = policies
    .map((item) => ({ item, company: item.data.source?.provider || insurerIn(item.data.provider) || insurerIn(item.data.name), premium: item.data.premium || item.data.source?.amount || 0 }))
    .sort((a, b) => a.item.createdAt.localeCompare(b.item.createdAt) || a.item.id.localeCompare(b.item.id));

  return known.map(({ item, company, premium }) => {
    const d = item.data;
    const same = known.filter((k) => k.company === company);
    const twins = same.filter((k) => k.item === item || (!!premium && !!k.premium && near(k.premium, premium)));
    const all = byCompany.get(company) ?? [];
    const own = all.filter((t) => (premium ? near(-t.amount, premium) : same.length === 1));
    const good = own.filter((t) => !back.has(t));
    const every: Cover["every"] = d.every || rhythm(good.map((t) => t.date)) || (/^PM[JS]/.test(company) ? "year" : "");
    const result = (state: Cover["state"], text: string, more: Partial<Cover> = {}): Cover => ({ item, state, text, every, due: "", last: d.paid ?? "", ...more });
    if (every === "once") return result("once", "Nothing more to pay.");

    const seen = good.map((t) => t.date);
    const mine = twins.length > 1 && every ? (streams(seen, every)[twins.findIndex((k) => k.item === item)] ?? []) : seen;
    const paid = [...new Set([...mine, ...(d.paid ? [d.paid] : [])])].sort();
    const last = paid.at(-1) ?? "";
    const lastText = last ? `Last paid on ${showDate(last)}. ` : "";
    if (!premium && same.length > 1 && all.length) return result("unknown", `You have more than one ${company} policy. Add this one's premium so they can be told apart.`, { last });
    if (!every) return result("unknown", `${lastText}Say how often the premium is paid, and Kryptes can tell you when one is missing.`, { last });
    let due = paid.length ? nextDue(paid, every) : d.date;
    // The date on the policy is better than one worked out from a payment
    if (every === "year" && d.date && due && Math.abs(day(d.date) - day(due)) <= EARLY.year) due = d.date;
    if (!due) return result("unknown", "No payment to this company was found in your statements. Add the date it was last paid.");

    const both = twins.length > 1 ? ` You have ${twins.length} policies here with about this premium, so check each of them.` : "";
    const sent = own.filter((t) => back.has(t) && t.date > last).at(-1);
    if (sent) return result("returned", `The bank sent back ${rupees(-sent.amount)} on ${showDate(back.get(sent)!.date)}, so this premium was not paid. No later payment was found.${both}`, { due, last });

    // Another amount to the same company may be this premium after a rise. One that was also paid before is another policy.
    const other = now > plusDays(due, wait(every)) && all.filter((t) => !back.has(t) && day(t.date) >= day(due) - EARLY[every] && t.date > last && !same.some((k) => k.premium && near(k.premium, -t.amount))
      && !all.some((x) => x.date < t.date && x.date <= last && near(x.amount * -1, -t.amount))).at(-1);
    if (other) return result("changed", `${rupees(-other.amount)} was paid to this company on ${showDate(other.date)}, instead of the usual ${rupees(premium)}. Was it for this policy?`, { due, last, other: { date: other.date, amount: -other.amount } });

    // The first due date since the last payment that the statements can answer for
    const payments = new Set(good.filter((t) => mine.includes(t.date)));
    const early = Math.min(EARLY[every], 20);
    let until = "";
    for (let n = 0, at = due; now > plusDays(at, wait(every)); n += MONTHS[every], at = plusMonths(due, n)) {
      const end = coveredTo(spans, payments, plusDays(at, -early) > last ? plusDays(at, -early) : last);
      if (end < plusDays(at, wait(every))) continue;
      [due, until] = [at, end];
      break;
    }
    // A company that never appears may be paid from another account, or be written differently
    if (until && !all.length) return result("unseen", `${lastText}One was expected about ${showDate(due)}, but no payment to this company is in your statements. If you pay another way, add the date you paid.`, { due, last });
    if (until) {
      const fee = txns.find((t) => isBounceFee(t) && day(t.date) >= day(due) - 3 && day(t.date) <= day(due) + 15);
      const end = plusDays(due, graceDays(every));
      return result("unpaid", [
        `${lastText}One was expected about ${showDate(due)}. Your statements run to ${showDate(until)} and show no payment.`,
        fee ? `Your bank charged a fee for a failed payment on ${showDate(fee.date)}.` : "",
        now <= end ? `Many life and health policies can still be paid until about ${showDate(end)}.` : "The extra days most companies give have passed, so ask whether you are still covered.",
      ].filter(Boolean).join(" ") + both, { due, last });
    }
    if (now > plusDays(due, wait(every))) return result("unseen", `${lastText}The next one was expected about ${showDate(due)}, but your statements do not cover that date. Add a newer one to check.`, { due, last });
    const days = day(due) - day(now);
    const soon = every === "month" ? days < 0 : days <= d.notice;
    return result(soon ? "due" : "ok", `${lastText}${days < 0 ? `One was expected about ${showDate(due)}. It can take a few days to show.` : `Next one expected about ${showDate(due)}.`}`, { due, last });
  });
}
