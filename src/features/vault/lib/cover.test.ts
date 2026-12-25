import { describe, expect, it } from "vitest";
import { attention, datesOf, urgent } from "./attention";
import { watchCover } from "./cover";
import { findRecords, insurerIn, newFindings, returnedPayments, sourceOf } from "./family";
import type { Item, RecordData, Txn } from "./items";
import { byMonth, insights } from "./statements";

const t = (date: string, text: string, rupees: number): Txn => ({ date, text, amount: Math.round(rupees * 100), category: "" });
const LIC = "ACH D- LIC OF INDIA-77";
const st = (id: string, ...txns: Txn[]) => ({ id, kind: "statement", createdAt: "", updatedAt: "", data: { name: id, txns } }) as Item<"statement">;
const pol = (data: Partial<RecordData> = {}, id = "p") =>
  ({ id, kind: "record", createdAt: "", updatedAt: "", data: { type: "insurance", name: "LIC policy", provider: "LIC", number: "", holder: "", nominee: "yes", nomineeName: "", date: "", notice: 30, paper: "", contact: "", documentId: "", notes: "", premium: 240000, ...data } }) as Item<"record">;
/** A month of ordinary spending, so the statement covers it from start to end */
const life = (month: string) => ["01", "09", "17", "27"].map((d) => t(`${month}-${d}`, "UPI-KIRANA-1@ybl", -300));
const one = (now: string, ...items: Item[]) => watchCover(items, now)[0];

describe("cover watch", () => {
  const months = ["2026-01", "2026-02", "2026-03"];
  const paid = months.flatMap((m) => [...life(m), t(`${m}-05`, LIC, -2400)]);

  it("is quiet while premiums arrive, and works out how often by itself", () => {
    const c = one("2026-03-30", pol(), st("a", ...paid));
    expect([c.state, c.every, c.last, c.due]).toEqual(["ok", "month", "2026-03-05", "2026-04-05"]);
    expect(attention([pol(), st("a", ...paid)], "2026-03-30")).toEqual([]);
  });
  it("warns when the statements cover the due date and no payment is there", () => {
    const items = [pol(), st("a", ...paid), st("b", ...life("2026-04"))];
    const c = one("2026-04-28", ...items);
    expect([c.state, c.due]).toEqual(["unpaid", "2026-04-05"]);
    expect(c.text).toBe("Last paid on 5 Mar 2026. One was expected about 5 Apr 2026. Your statements run to 27 Apr 2026 and show no payment. The extra days most companies give have passed, so ask whether you are still covered.");
    expect(one("2026-04-18", ...items).text).toContain("until about 20 Apr 2026");
    expect(urgent(attention(items, "2026-04-28"))).toBe(1);
  });
  it("does not call a premium missing when it cannot know", () => {
    // No newer statement
    expect(one("2026-05-20", pol(), st("a", ...paid)).state).toBe("unseen");
    expect(urgent(attention([pol(), st("a", ...paid)], "2026-05-20"))).toBe(0);
    // The statement stops two days after the due date
    expect(one("2026-04-20", pol(), st("a", ...paid), st("b", t("2026-04-01", "X", -1), t("2026-04-07", "Y", -1))).state).toBe("unseen");
    // Only another account covers the due date
    const other = st("sbi", ...["2026-02", "2026-03", "2026-04"].flatMap(life));
    expect(one("2026-04-28", pol(), st("a", ...paid), other).state).toBe("unseen");
    // The company never appears in the statements
    expect(one("2026-04-28", pol({ provider: "Kotak Life", every: "year", date: "2026-04-05" }), st("b", ...paid, ...life("2026-04"))).state).toBe("unseen");
  });
  it("still finds a later missed month when one month has no statement", () => {
    const c = one("2026-05-28", pol(), st("a", ...paid), st("c", ...life("2026-05")));
    expect([c.state, c.due]).toEqual(["unpaid", "2026-05-05"]);
  });
  it("allows late, early and month-end payments without moving the due date", () => {
    const at = (...dates: string[]) => one("2026-06-01", pol({ every: "month" }), st("a", ...dates.map((d) => t(d, LIC, -2400)))).due;
    expect(at("2026-01-05", "2026-02-20")).toBe("2026-03-05");
    expect(at("2026-01-05", "2026-02-03", "2026-03-05")).toBe("2026-04-03");
    expect(at("2026-01-31", "2026-02-28", "2026-03-31")).toBe("2026-04-28");
    expect(at("2026-01-31")).toBe("2026-02-28");
  });
  it("knows a payment that the bank sent back was not paid", () => {
    const april = [...life("2026-04"), t("2026-04-05", LIC, -2400)];
    for (const text of ["ACH D RTN-LIC OF INDIA", "NACH RETURN INSUFFICIENT FUNDS", "REV-ACH 88"]) {
      const items = [pol(), st("a", ...paid, ...april, t("2026-04-06", text, 2400))];
      expect(one("2026-04-10", ...items).state).toBe("returned");
      expect(attention(items, "2026-04-10")[0].level).toBe("unpaid");
      // Tried again two days later
      expect(one("2026-04-28", ...items, st("b", t("2026-04-08", LIC, -2400))).state).toBe("ok");
    }
    expect(returnedPayments([t("2026-04-05", LIC, -2400), t("2026-04-06", "NEFT SALARY", 2400), t("2026-04-06", "ACH RTN", 2300)]).size).toBe(0);
    expect(findRecords([t("2026-04-05", LIC, -2400), t("2026-04-06", "ACH D RTN-LIC", 2400)])).toEqual([]);
  });
  it("counts a payment that came back as neither spent nor earned", () => {
    const txns = [
      t("2026-03-01", "SALARY", 50000), t("2026-03-31", LIC, -2400), t("2026-04-02", "ACH D RTN-LIC", 2400), t("2026-04-08", LIC, -2400), t("2026-04-09", "UPI-RAVI", 500),
      t("2026-05-05", LIC, -2400), t("2026-05-06", "ACH RTN", 2400),
    ];
    const skip = new Set([...returnedPayments(txns)].flat());
    const months = byMonth(txns, skip);
    // May holds nothing else, and still has to be there to open
    expect(months.map((m) => [m.month, m.income, m.spent])).toEqual([["2026-03", 5000000, 0], ["2026-04", 50000, 240000], ["2026-05", 0, 0]]);
    expect(insights(months, "2026-04", txns, skip).at(-1)).toMatch(/^₹2,400 came back/);
    expect(insights(months, "2026-05", txns, skip).join()).not.toContain("largest");
    expect(byMonth(txns)[0].spent).toBe(240000);
  });
  it("uses the bank's failed payment fee as a hint, never as a premium", () => {
    const items = [pol(), st("a", ...paid, ...life("2026-04"), t("2026-04-07", "NACH RTN CHRG LIC 0504", -590))];
    expect(one("2026-04-28", ...items).text).toContain("failed payment on 7 Apr 2026");
    expect(findRecords([t("2026-04-07", "ACH RETURN CHARGES LIC", -590), t("2026-04-07", "NACH BOUNCE FEE LIC", -590)])).toEqual([]);
  });
  it("asks when the amount changed, and keeps other policies out of it", () => {
    const base = [t("2025-04-10", "STAR HEALTH INS", -10000), ...life("2025-04")];
    const star = pol({ provider: "Star Health", premium: 1000000, every: "year" });
    const raised = st("b", ...life("2026-04"), t("2026-04-08", "STAR HEALTH INS", -12500));
    const c = one("2026-04-28", star, st("a", ...base), raised);
    expect([c.state, c.other]).toEqual(["changed", { date: "2026-04-08", amount: 1250000 }]);
    // Confirmed: the new premium counts from now on and is not suggested as another policy
    const sure = pol({ provider: "Star Health", premium: 1250000, every: "year", paid: "2026-04-08", source: { type: "insurance", provider: "Star Health", amount: 1000000 } });
    expect([one("2026-04-28", sure, st("a", ...base), raised)].map((x) => [x.state, x.due])).toEqual([["ok", "2027-04-08"]]);
    expect(newFindings(findRecords([...base, ...raised.data.txns]), [sure.data], [])).toEqual([]);
    // A second policy that was already being paid is not this premium
    const second = [...paid, ...months.map((m) => t(`${m}-12`, LIC, -900)), ...life("2026-04"), t("2026-04-12", LIC, -900)];
    expect(one("2026-04-28", pol(), st("a", ...second)).state).toBe("unpaid");
  });
  it("tells two policies with the same premium apart", () => {
    const both = [pol({ every: "year" }, "a"), pol({ every: "year" }, "b")];
    const s = st("s", ...["2025-05", "2025-11", "2026-05"].flatMap(life), ...["2025-05-10", "2025-11-10"].map((d) => t(d, LIC, -2400)));
    const year = st("rest", ...["2025-12", "2026-01", "2026-02", "2026-03", "2026-04"].flatMap(life));
    const c = watchCover([...both, s, year], "2026-05-28");
    expect(c.map((x) => [x.state, x.due])).toEqual([["unpaid", "2026-05-10"], ["ok", "2026-11-10"]]);
    expect(c[0].text).toContain("2 policies here");
    const blank = pol({ premium: undefined }, "c");
    expect(watchCover([blank, both[0], s], "2026-05-28").find((x) => x.item.id === "c")!.state).toBe("unknown");
  });
  it("counts what was paid by hand, once-only policies and government schemes", () => {
    const april = st("b", ...life("2026-04"));
    expect(one("2026-04-28", pol({ every: "month", paid: "2026-04-15" }), st("a", ...paid), april).due).toBe("2026-05-05");
    expect(one("2030-01-01", pol({ every: "once" }), st("a", ...paid)).state).toBe("once");
    const f = findRecords([t("2025-05-28", "PMJJBY RENEWAL", -436)])[0];
    expect(one("2026-01-01", pol({ provider: f.provider, premium: undefined, source: sourceOf(f) }), st("a", t("2025-05-28", "PMJJBY RENEWAL", -436))).due).toBe("2026-05-28");
    expect(one("2026-01-01", pol(), st("a", t("2025-05-28", LIC, -2400))).state).toBe("unknown");
    expect(["lic of india", "LIC", "Life Insurance Corporation"].map(insurerIn)).toEqual(["LIC", "LIC", "LIC"]);
    expect(insurerIn("Kotak Life Insurance Ltd")).toBe(findRecords([t("2026-01-01", "NACH-KOTAK LIFE INSURANCE-9", -1)])[0].provider);
  });
  it("treats a yearly premium and its renewal date as one reminder", () => {
    const yearly = (date: string) => pol({ every: "year", date });
    const s = st("a", ...life("2025-06"), t("2025-06-10", LIC, -2400));
    const soon = attention([yearly("2026-06-14"), s], "2026-05-28");
    expect(soon.map((a) => [a.level, a.cover])).toEqual([["soon", true]]);
    const done = attention([yearly("2025-06-14"), s], "2025-07-10");
    expect(done.map((a) => [a.level, a.text])).toEqual([["check", "Paid on 10 Jun 2025. Change the renewal date to the next one"]]);
    expect(datesOf([yearly("2026-06-14"), s], "2025-07-10").map((d) => d.id)).toEqual(["p"]);
    expect(datesOf([yearly(""), s], "2025-07-10").map((d) => [d.id, d.date])).toEqual([["p-premium", "2026-06-10"]]);
    expect(datesOf([pol(), st("a", ...paid)], "2026-03-30")).toEqual([]);
  });
});
