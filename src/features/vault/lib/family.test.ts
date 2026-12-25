import { describe, expect, it } from "vitest";
import { attention, datesOf, urgent } from "./attention";
import { calendar, cardEnds, describe as say, findRecords, newFindings, recordFields, sourceOf, titleOf, today } from "./family";
import type { Item, RecordData, Txn } from "./items";

const t = (date: string, text: string, rupees: number): Txn => ({ date, text, amount: rupees * 100, category: "Other" });
const rec = (id: string, data: Partial<RecordData>) =>
  ({ id, kind: "record", createdAt: "", updatedAt: "", data: { type: "insurance", name: id, provider: "", number: "", holder: "", nominee: "yes", nomineeName: "", date: "", notice: 30, paper: "", contact: "", documentId: "", notes: "", ...data } }) as Item<"record">;
const brief = (txns: Txn[]) => findRecords(txns).map((f) => [f.type, f.provider, f.amount / 100, f.times, f.every]);

describe("finding records in statements", () => {
  it("knows the common Indian policies, loans and savings", () => {
    const one = (text: string, amount = -100) => findRecords([t("2026-01-05", text, amount)]).map((f) => `${f.type}: ${f.provider}`)[0];
    expect(one("ACH D- LIC OF INDIA-00012345")).toBe("insurance: LIC");
    expect(one("NACH/LIC HOUSING FINANCE/991")).toBe("loan: LIC Housing Finance");
    expect(one("PMJJBY RENEWAL 436")).toBe("insurance: PMJJBY life cover");
    expect(one("UPI-STAR HEALTH AND ALLIED INSURANCE-star@hdfc")).toBe("insurance: Star Health");
    expect(one("ACH-DR-INDIAN CLEARING CORP-SIP")).toBe("investment: Mutual funds");
    expect(one("UPI/ZERODHA BROKING/pay")).toBe("investment: Zerodha");
    expect(one("LOCKER RENT 2026-27")).toBe("locker: Bank locker");
    expect(one("APY_500123_MAR26")).toBe("pension: Atal Pension Yojana");
    expect(one("ACH C- TCS LTD FINAL DIV", 280)).toBe("investment: TCS");
    expect(one("INT ON FD 50300", 900)).toBe("deposit: Fixed deposit");
    expect(one("EMI 12/24 CHQ S11")).toBe("loan: Loan");
  });
  it("names them the way people say it", () => {
    const named = (text: string) => titleOf(findRecords([t("2026-01-05", text, -100)])[0]);
    expect(["LIC OF INDIA", "NACH-HOME LOAN EMI", "SIP ICCL", "ACH HDFC HOUSING FIN", "SBI HOME LOAN", "CC PAYMENT", "PMSBY", "LOAN EMI"].map(named))
      .toEqual(["LIC policy", "Home loan", "Mutual funds", "HDFC Housing Fin loan", "SBI Home loan", "Credit card", "PMSBY accident cover", "Loan"]);
  });
  it("stays quiet about everyday payments, refunds and look-alikes", () => {
    const everyday = ["UPI-SWIGGY-1@icici", "UPI/LICIOUS/9", "YOUTUBE PREMIUM", "POS CROMA MG RD", "UPI-PREMIUM KIRANA", "DIGILOCKER", "UPI-RAVI KUMAR-98@ybl", "NEFT SALARY", "UPI/MUFTI DIVYA/1", "SMS CHRG"];
    expect(brief(everyday.map((x) => t("2026-01-05", x, -100)))).toEqual([]);
    expect(brief([t("2026-01-05", "LIC OF INDIA REFUND", 500), t("2026-01-05", "UPI-DIVYA-1@ybl", 500)])).toEqual([]);
  });
  it("tells two policies apart, joins small changes, and works out how often", () => {
    const months = ["2026-01-05", "2026-02-05", "2026-03-05", "2026-04-06"];
    const txns = [
      ...months.map((d, i) => t(d, `ACH D- LIC OF INDIA-${i}77`, i < 2 ? -2450 : -2400)),
      ...["2025-03-10", "2026-03-11"].map((d) => t(d, "LIC OF INDIA 88", -18000)),
      ...months.map((d) => t(d, "NACH BAJAJ FINANCE", -5000)),
      t("2026-02-20", "NACH BAJAJ FINANCE", -590),
      ...[-4000, -19000, -900].map((a, i) => t(months[i], "CC BILL PAYMENT", a)),
    ];
    expect(brief(txns)).toEqual([
      ["insurance", "LIC", 18000, 2, "year"],
      ["insurance", "LIC", 2400, 4, "month"],
      ["loan", "Bajaj Finance", 5000, 4, "month"],
      ["loan", "Credit card", 900, 3, "month"],
    ]);
    expect(say(findRecords(txns)[1])).toBe("₹2,400 paid every month, 4 times. Last on 6 Apr 2026.");
  });
  it("does not suggest again what was saved or ignored, but does suggest a second policy", () => {
    const first = findRecords([t("2026-01-05", "LIC", -2400)]);
    const later = findRecords([t("2026-01-05", "LIC", -2400), t("2026-02-05", "LIC", -2450), t("2026-02-09", "LIC", -9000), t("2026-02-09", "NPS", -500)]);
    const left = newFindings(later, [rec("a", { source: sourceOf(first[0]) }).data], [sourceOf(later.find((f) => f.provider === "NPS")!)]);
    expect(left.map((f) => f.amount)).toEqual([900000]);
    expect(newFindings(findRecords([t("2026-01-01", "FD THROUGH NET", -50000), t("2026-02-01", "INT ON FD 1", 300)]), [], [])).toHaveLength(1);
  });
});

describe("what needs attention", () => {
  const card = { id: "c", kind: "card", createdAt: "", updatedAt: "", data: { bank: "HDFC", holder: "", number: "4111", expiry: "02/28", cvv: "", notes: "" } } as Item<"card">;
  const bank = (nominee?: string) => ({ id: "b", kind: "bank", createdAt: "", updatedAt: "", data: { bank: "SBI", holder: "", number: "1", ifsc: "", accountType: "", notes: "", nominee } }) as Item<"bank">;
  it("respects each notice period and puts the worst first", () => {
    const items = [bank(), rec("late", { date: "2026-05-30" }), rec("today", { date: "2026-06-01" }), rec("far", { date: "2026-07-02" }), rec("edge", { date: "2026-07-01" }), rec("early", { date: "2026-08-30", notice: 90, nominee: "no" }), rec("loan", { type: "loan", nominee: "" })];
    const a = attention(items, "2026-06-01");
    expect(a.map((x) => [x.item.id, x.level])).toEqual([["late", "expired"], ["today", "soon"], ["edge", "soon"], ["early", "soon"], ["early", "no-nominee"], ["b", "check"]]);
    expect(a[0].text).toBe("Renewal date 30 May 2026, 2 days ago");
    expect(urgent(a)).toBe(5);
  });
  it("lets a card run to the end of its month, leap years included", () => {
    expect(cardEnds("02/28")).toBe("2028-02-29");
    expect(cardEnds("12/29")).toBe("2029-12-31");
    expect(cardEnds("13/29")).toBe("");
    expect(attention([card], "2028-02-29")[0].text).toContain("today");
    expect(attention([card], "2028-03-01")[0].level).toBe("expired");
    expect(attention([bank("yes")], "2028-03-01")).toEqual([]);
  });
  it("uses the date on this device, not in UTC", () => expect(today(new Date(2026, 0, 5, 0, 10))).toBe("2026-01-05"));
});

it("writes a calendar file with safe text, folded lines and only future dates", () => {
  const items = [rec("a", { name: `Papa; मेरी बीमा, ${"लंबा ".repeat(20)}\nX`, date: "2026-12-31", notice: 7 }), rec("old", { date: "2020-01-01" }), rec("none", {})];
  const ics = calendar(datesOf(items, "2026-06-01"), new Date("2026-06-01T10:00:00.123Z"));
  expect(ics.split("\r\n").every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
  const flat = ics.replace(/\r\n /g, "");
  expect(flat).toContain("DTSTAMP:20260601T100000Z\r\nDTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101\r\nSUMMARY:Papa\\; मेरी बीमा\\, ");
  expect(flat).toContain("\\nX: renewal date");
  expect(flat).toContain("TRIGGER:-P7D");
  expect(flat.match(/BEGIN:VEVENT/g)).toHaveLength(1);
});

it("shares only what is filled in", () =>
  expect(recordFields(rec("a", { number: "77", nominee: "no", date: "2026-01-05" }).data)).toEqual([{ label: "Number", value: "77" }, { label: "Nominee", value: "None" }, { label: "Renewal date", value: "5 Jan 2026" }]));
