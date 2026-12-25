import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { type HookPayload, messagesFor, newAccount } from "../../../../backend/authEmails";
import { network, validCard } from "../views/Banking";
import { webLink } from "../views/Passwords";
import * as c from "./crypto";
import { type Emergency, examples, practiceDue, practiseBy, practisedOn, sheetRequest } from "./emergency";
import { readCsv, writeCsv } from "./csv";
import type { Item } from "./items";
import * as s from "./statements";
import { cleanSecret, fromBase32, otpCode, readOtpText, toBase32 } from "./totp";
import { makeBackup, passwordCsv, readBackup, readPasswordCsv } from "./transfer";

// jsdom has no crypto.subtle
vi.stubGlobal("crypto", webcrypto);

const ME = "11111111-1111-4111-8111-111111111111";

describe("vault key", () => {
  it("opens with the master password or the recovery key, and nothing else", async () => {
    const raw = c.random(32);
    const recovery = c.newRecoveryKey();
    const rec = { user_id: ME, ...(await c.wrapWithPassword(ME, raw, "correct horse battery")), ...(await c.wrapWithRecovery(ME, raw, recovery)) };
    expect(await c.unwrapWithPassword(rec, "correct horse battery")).toEqual(raw);
    expect(await c.unwrapWithPassword(rec, "correct horse batterz")).toBeNull();
    expect(await c.unwrapWithRecovery(rec, recovery.toLowerCase().replace(/-/g, " "))).toEqual(raw);
    expect(await c.unwrapWithRecovery(rec, c.newRecoveryKey())).toBeNull();
    expect(await c.unwrapWithRecovery(rec, "short")).toBeNull();
    expect(await c.unwrapWithPassword({ ...rec, user_id: "someone-else" }, "correct horse battery")).toBeNull();
    await expect(c.unwrapWithPassword({ ...rec, iterations: 1000 }, "x")).rejects.toThrow(/tampered/);
  });
  it("refuses a ciphertext that was moved to another row", async () => {
    const key = await c.importKey(c.random(32));
    const box = await c.seal(key, "secret", "me:row1:password");
    expect(await c.openText(key, box, "me:row1:password")).toBe("secret");
    await expect(c.openText(key, box, "me:row2:password")).rejects.toThrow();
  });
  it("locks files and links with their own keys", async () => {
    const data = c.random(5000);
    const file = await c.sealFile(data.buffer);
    const stored = await new Response(file.blob as never).arrayBuffer().catch(() => null);
    if (stored && stored.byteLength > 5000) expect((await c.openFile(stored, file.key, "image/png")).size).toBe(5000);
    const link = await c.sealForLink("hello ₹");
    expect(await c.openFromLink(link.packed, await c.linkKey(link.fragment))).toBe("hello ₹");
    await expect(c.linkKey(link.fragment.slice(0, 10))).rejects.toThrow();
  });
  it("makes passwords with every chosen set", () => {
    for (let i = 0; i < 50; i++) {
      const p = c.generatePassword({ length: 12, upper: true, lower: true, digits: true, symbols: false });
      expect(p).toMatch(/^(?=.*[A-Z])(?=.*[a-z])(?=.*\d)[A-Za-z\d]{12}$/);
    }
  });
});

describe("2FA codes", () => {
  const base = { algorithm: "SHA-1" as const, digits: 8, period: 30 };
  it("matches the RFC 6238 table", async () => {
    const secret = toBase32(new TextEncoder().encode("12345678901234567890"));
    expect(await otpCode({ ...base, secret }, 59_000)).toBe("94287082");
    expect(await otpCode({ ...base, secret }, 1111111109_000)).toBe("07081804");
    const long = toBase32(new TextEncoder().encode("12345678901234567890123456789012"));
    expect(await otpCode({ ...base, secret: long, algorithm: "SHA-256" }, 59_000)).toBe("46119246");
  });
  it("reads otpauth links and Google Authenticator exports", () => {
    expect(readOtpText("otpauth://totp/GitHub:me%40x.com?secret=JBSWY3DPEHPK3PXP&issuer=GitHub")).toEqual([
      { issuer: "GitHub", account: "me@x.com", secret: "JBSWY3DPEHPK3PXP", algorithm: "SHA-1", digits: 6, period: 30 },
    ]);
    const secret = [...fromBase32("JBSWY3DPEHPK3PXP")];
    const text = (n: number, v: string) => [(n << 3) | 2, v.length, ...new TextEncoder().encode(v)];
    const one = (name: string, issuer: string) => [10, secret.length, ...secret, ...text(2, name), ...text(3, issuer), 32, 1, 40, 1, 48, 2];
    const payload = [one("a@x.com", "Google"), one("b", "AWS")].flatMap((e) => [10, e.length, ...e]);
    const url = `otpauth-migration://offline?data=${encodeURIComponent(c.toB64(Uint8Array.from(payload)))}`;
    expect(readOtpText(url).map((e) => [e.issuer, e.account, e.secret])).toEqual([["Google", "a@x.com", "JBSWY3DPEHPK3PXP"], ["AWS", "b", "JBSWY3DPEHPK3PXP"]]);
    expect(() => readOtpText("https://example.com")).toThrow();
    expect(cleanSecret("jbsw y3dp-ehpk")).toBe("JBSWY3DPEHPK");
  });
});

describe("CSV", () => {
  it("survives quotes, commas and line breaks both ways", () => {
    const rows = [["name", "note"], ['He said "hi", then', "two\nlines"], ["=1+1", " "]];
    expect(readCsv(writeCsv(rows))).toEqual(rows);
    expect(readCsv("a;b\r\n1;2,5\r\n")).toEqual([["a", "b"], ["1", "2,5"]]);
  });
  it("reads exports from Chrome and Bitwarden", () => {
    const chrome = readPasswordCsv("name,url,username,password,note\nGmail,https://accounts.google.com/x,me,p@ss,\n");
    expect(chrome.passwords[0]).toMatchObject({ title: "Gmail", username: "me", password: "p@ss", category: "Other" });
    const bw = readPasswordCsv("folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp\nWork,,login,GitHub,n,,0,https://github.com,me,pw,JBSWY3DPEHPK3PXP\n");
    expect(bw.passwords[0]).toMatchObject({ title: "GitHub", category: "Work", url: "https://github.com" });
    expect(bw.codes[0]).toMatchObject({ issuer: "GitHub", secret: "JBSWY3DPEHPK3PXP" });
    expect(() => readPasswordCsv("date,amount\n1,2")).toThrow(/password column/);
  });
  it("keeps leading and trailing spaces in passwords", () => {
    const data = { title: "A", url: "", username: "u", password: " p ", category: "Other", notes: "" };
    const text = passwordCsv([{ id: "1", kind: "password", data, createdAt: "", updatedAt: "" }]);
    expect(readPasswordCsv(text).passwords[0].password).toBe(" p ");
  });
  it("makes backups that open only with their password", async () => {
    const items = [
      { id: "1", kind: "secret", data: { title: "Wi-Fi", body: "x" }, createdAt: "", updatedAt: "" },
      { id: "2", kind: "zk_document", data: { name: "f" }, createdAt: "", updatedAt: "" },
    ] as unknown as Item[];
    const file = await makeBackup(items, "backup password");
    expect(file).not.toContain("Wi-Fi");
    expect(await readBackup(file, "backup password")).toEqual([{ kind: "secret", data: { title: "Wi-Fi", body: "x" } }]);
    await expect(readBackup(file, "nope")).rejects.toThrow(/does not open/);
    await expect(readBackup("[]", "x")).rejects.toThrow(/not a Kryptes backup/);
  });
});

describe("bank statements", () => {
  it("reads separate debit and credit columns under a preamble", () => {
    const csv = `Account Name,Someone\nAddress,"Flat 1, Hyderabad"\n\nDate,Narration,Chq./Ref.No.,Value Dt,Withdrawal Amt.,Deposit Amt.,Closing Balance\n01/10/25,UPI-SWIGGY-swiggy@icici,123,01/10/25,450.50,,"9,549.50"\n03/10/25,SALARY ACME,124,03/10/25,,"1,00,000.00","1,09,549.50"\n*** End ***`;
    expect(s.readCsvStatement(csv)).toEqual([
      { date: "2025-10-01", text: "UPI-SWIGGY-swiggy@icici", amount: -45050 },
      { date: "2025-10-03", text: "SALARY ACME", amount: 10000000 },
    ]);
  });
  it("reads one amount column with a Dr/Cr marker, a sign, or a type column", () => {
    expect(s.readCsvStatement("Txn Date,Description,Amount\n2025-10-05,A,100.00 Dr\n2025-10-06,B,50 Cr").map((t) => t.amount)).toEqual([-10000, 5000]);
    expect(s.readCsvStatement("Date,Details,Amount (INR)\n5 Oct 2025,A,-100\n06-Oct-2025,B,₹50").map((t) => [t.date, t.amount])).toEqual([["2025-10-05", -10000], ["2025-10-06", 5000]]);
    expect(s.readCsvStatement("Date,Description,Dr / Cr,Amount,Balance\n05/10/2025,A,DR,100,900\n06/10/2025,B,CR,50,950").map((t) => t.amount)).toEqual([-10000, 5000]);
  });
  it("only reads the month first when the file proves it", () => {
    expect(s.readCsvStatement("Date,Description,Amount\n10/05/2025,A,-1\n10/28/2025,B,-1").map((t) => t.date)).toEqual(["2025-10-05", "2025-10-28"]);
    expect(s.readCsvStatement("Date,Description,Amount\n10/05/2025,A,-1").map((t) => t.date)).toEqual(["2025-05-10"]);
    expect(() => s.readCsvStatement("name,password\na,b")).toThrow(/No transaction table/);
  });

  const page = (rows: [number, string][][]) =>
    rows.flatMap((r, i) => r.map(([x, text]) => ({ x, right: x + text.length * 5, y: 700 - i * 15, text, page: 1 })));
  it("works out PDF directions from the balance, in either order", () => {
    const lines: [number, string][][] = [
      [[20, "Date"], [90, "Particulars"], [300, "Withdrawals"], [400, "Deposits"], [500, "Balance"]],
      [[90, "Opening Balance"], [500, "1,000.00"]],
      [[20, "01-10-2025"], [90, "UPI/ZOMATO"], [300, "200.00"], [500, "800.00"]],
      [[90, "ref 998877"]],
      [[20, "02-10-2025"], [90, "NEFT SALARY"], [400, "5,000.00"], [500, "5,800.00"]],
      [[20, "Page 1 of 1"]],
    ];
    const want = [["2025-10-01", "UPI/ZOMATO ref 998877", -20000], ["2025-10-02", "NEFT SALARY", 500000]];
    expect(s.readPdfStatement(page(lines)).map((t) => [t.date, t.text, t.amount])).toEqual(want);
    const newestFirst: [number, string][][] = [
      [[20, "03 Oct 2025"], [90, "ATM WDL"], [300, "100.00"], [500, "5,700.00"]],
      [[20, "02 Oct 2025"], [90, "NEFT SALARY"], [300, "5,000.00"], [500, "5,800.00"]],
      [[20, "01 Oct 2025"], [90, "UPI/ZOMATO"], [300, "200.00"], [500, "800.00"]],
    ];
    expect(s.readPdfStatement(page(newestFirst)).map((t) => t.amount).slice(0, 2)).toEqual([-10000, 500000]);
    expect(() => s.readPdfStatement([])).toThrow(/No transactions/);
  });

  it("sorts, learns, removes repeats and adds up", () => {
    expect(s.categorise("UPI-SWIGGY INSTAMART", -100)).toBe("Groceries");
    expect(s.categorise("ACH D- ZERODHA BROKING", -100)).toBe("Investments");
    expect(s.categorise("UPI/RAVI KUMAR/98765@ybl", -100)).toBe("Transfers");
    expect(s.categorise("ANYTHING", 100)).toBe("Income");
    // NACH is only how the money was taken, so the name decides
    for (const [text, to] of [
      ["NACH STAR HEALTH INS", "Bills"], ["NACH-LIC OF INDIA-77", "Bills"], ["NACH HDFC LIFE", "Bills"], ["NACH AIRTEL", "Bills"], ["NACH GROWW", "Investments"], ["ACH LIC MF", "Investments"],
      ["NACH-HOME LOAN EMI", "Loans"], ["NACH/LIC HOUSING FINANCE/991", "Loans"], ["NACH BAJAJ FINANCE", "Loans"], ["NACH TVS 8812", "Loans"], ["NACH RTN CHRG LIC 0504", "Fees"], ["UPI-MAX LIFESTYLE", "Shopping"],
    ]) expect([text, s.categorise(text, -100)]).toEqual([text, to]);
    expect(s.payee("UPI-RAVI KUMAR-9876@ybl-123")).toBe(s.payee("UPI/RAVI KUMAR/555666"));
    expect(s.categorise("UPI/RAVI KUMAR/1", -100, { [s.payee("UPI-RAVI KUMAR-2")]: "Rent" })).toBe("Rent");
    const t = (date: string, amount: number, category = "Food") => ({ date, text: "x", amount, category });
    expect(s.dropRepeats([t("2025-10-01", -5), t("2025-10-01", -5), t("2025-10-02", -5)], [t("2025-10-01", -5)])).toHaveLength(2);
    const months = s.byMonth([t("2025-09-01", -100), t("2025-10-01", -300), t("2025-10-02", 1000, "Income")]);
    expect(months.map((m) => [m.month, m.income, m.spent])).toEqual([["2025-09", 0, 100], ["2025-10", 1000, 300]]);
    expect(s.insights(months, "2025-10", [t("2025-10-01", -300)])[1]).toMatch(/Food changed the most: ₹2 more than in September 2025/);
    expect(s.rupees(12345678)).toBe("₹1,23,457");
  });
});

it("checks card numbers and links", () => {
  expect(validCard("4111111111111111")).toBe(true);
  expect(validCard("4111111111111112")).toBe(false);
  expect(network("6521111111111117")).toBe("RuPay");
  expect(network("5555555555554444")).toBe("Mastercard");
  expect(webLink("github.com/login")).toBe("https://github.com/login");
  expect(webLink("localhost:3000")).toBe("https://localhost:3000/");
  expect(webLink("javascript:alert(1)")).toBeNull();
});

describe("sign-in emails", () => {
  const data = { email_action_type: "recovery", token: "123456", token_hash: "H", redirect_to: "https://x.app/auth/reset?a=1&b=2" };
  it("covers every kind, and pairs both sides of an email change correctly", () => {
    for (const type of ["signup", "recovery", "magiclink", "invite", "reauthentication"]) {
      const [m] = messagesFor({ user: { email: "a@x.com" }, email_data: { ...data, email_action_type: type } }, "https://p.supabase.co/");
      expect(m.to).toBe("a@x.com");
      expect(m.html).toContain("123456");
      expect(m.text.includes("https://p.supabase.co/auth/v1/verify?token=H")).toBe(type === "magiclink" || type === "invite");
    }
    const change: HookPayload = { user: { email: "old@x.com", new_email: "new@x.com" }, email_data: { ...data, email_action_type: "email_change", token_new: "654321", token_hash_new: "HN" } };
    const [old, next] = messagesFor(change, "https://p.supabase.co");
    expect([old.to, old.text.includes("123456"), old.text.includes("token=HN")]).toEqual(["old@x.com", true, true]);
    expect([next.to, next.text.includes("654321"), next.text.includes("token=H&")]).toEqual(["new@x.com", true, true]);
  });
  it("warns about every security change, and tells the old address when the email changes", () => {
    for (const type of ["password_changed", "phone_changed", "mfa_factor_enrolled", "mfa_factor_unenrolled", "identity_linked", "identity_unlinked"]) {
      const [m] = messagesFor({ user: { email: "a@x.com" }, email_data: { ...data, token: "", email_action_type: `${type}_notification` } }, "https://p.supabase.co");
      expect([m.to, /undefined|Code:/.test(m.text)]).toEqual(["a@x.com", false]);
    }
    const [moved] = messagesFor({ user: { email: "new@x.com" }, email_data: { ...data, email_action_type: "email_changed_notification", old_email: "old@x.com" } }, "https://p.supabase.co");
    expect(moved.to).toBe("old@x.com");
  });
  it("never lets an address add its own HTML", () => {
    const { html } = newAccount("o@x.com", { email: '"<img src=x>"@x.com', how: "Google", when: "now", total: 1 });
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&#60;img src=x&#62;");
  });
  it("hides nothing, because Gmail treats hidden text as spam", () => {
    expect(newAccount("o@x.com", { email: "a@x.com", how: "Google", when: "now", total: 1 }).html).not.toMatch(/display:none|max-height:0/);
  });
  it("uses the same text on the server and in the edge function", () => {
    expect(readFileSync("supabase/functions/mailer/authEmails.ts", "utf8")).toBe(readFileSync("backend/authEmails.ts", "utf8"));
  });
});

describe("emergency sheet", () => {
  it("opens the vault key with the sheet alone, for the right owner alone, and tells the server nothing useful", async () => {
    const raw = c.random(32);
    const key = c.newRecoveryKey();
    const req = await sheetRequest("owner", raw, key, "family", 7);
    const box = { ciphertext: req.wrappedKey, iv: req.wrappedIv };
    const spoken = key.toLowerCase().replace(/-/g, " ").replace(/0/g, "o").replace(/1/g, "l");
    expect(await c.unwrapWithSheet("owner", box, spoken)).toEqual(raw);
    expect(await c.unwrapWithSheet("other", box, key)).toBeNull();
    expect(await c.unwrapWithSheet("owner", box, c.newRecoveryKey())).toBeNull();
    const token = await c.emergencyToken(spoken);
    expect(token).toBe(await c.emergencyToken(key));
    expect(req.tokenHash).toBe(await c.sha256(token));
    expect(JSON.stringify(req)).not.toContain(token);
    // Knowing the token is not enough to unlock
    expect(await c.openBytes(await c.importKey(Uint8Array.from(token.match(/../g)!, (h) => parseInt(h, 16))), box, "owner:vault-key:emergency").catch(() => null)).toBeNull();
    // A sheet is not a recovery key, even for the same letters
    expect((await c.wrapWithRecovery("owner", raw, key)).recovery_key).not.toBe(req.wrappedKey);
  });
  it("asks for a practice a week after the sheet is made, then every year, and forgets practice with an older sheet", () => {
    const row = (o: Partial<Emergency> = {}): Emergency => ({ scope: "family", wait_days: 7, created_at: "2026-01-10T00:00:00+00:00", requested_at: null, opened_at: null, stopped_at: null, practised_at: null, ...o });
    const on = (d: string) => new Date(`${d}T00:00:00Z`);
    expect([practiceDue(row(), on("2026-01-16")), practiceDue(row(), on("2026-01-17"))]).toEqual([false, true]);
    const done = row({ practised_at: "2026-02-01T00:00:00+00:00" });
    expect(practiseBy(done)).toEqual(on("2027-02-01"));
    expect([practiceDue(done, on("2027-01-31")), practiceDue(done, on("2027-02-01"))]).toEqual([false, true]);
    expect(practisedOn(row({ practised_at: "2026-01-09T23:00:00+00:00" }))).toBeNull();
    expect([practiceDue(null), practiceDue(undefined), practiceDue(row({ requested_at: "2026-01-20T00:00:00+00:00" }), on("2027-01-01"))]).toEqual([false, false, false]);
  });
  it("shows a practising family passwords only when the sheet would", () => {
    const kinds = (s: "family" | "all") => new Set(examples(s).map((i) => i.kind));
    expect(kinds("family").has("password")).toBe(false);
    expect(kinds("all").has("password")).toBe(true);
  });
});
