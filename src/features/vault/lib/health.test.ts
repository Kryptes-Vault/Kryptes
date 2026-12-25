import { afterEach, describe, expect, it, vi } from "vitest";
import { generatePassword } from "./crypto";
import { findLeaks, healthOf, listed, mark, placeOf, sha1, weakness } from "./health";
import type { Item, PasswordData } from "./items";

const pw = (id: string, data: Partial<PasswordData>) =>
  ({ id, kind: "password", createdAt: "", updatedAt: "", data: { title: id, url: "", username: "", password: "", category: "Other", notes: "", ...data } }) as Item<"password">;
const STRONG = "tG7#kQz9!vLw2";

describe("weak passwords", () => {
  it.each([
    ["1234", "Only 4"], ["98347261", "Only numbers"], ["aaaaaaaaaa", "Mostly repeated"], ["abcdefgh1234", "Mostly repeated"], ["qwertyuiop", "Mostly repeated"], ["asdfghjkl1", "Mostly repeated"],
    ["password1", "very common"], ["P@ssw0rd2024!", "very common"], ["Welcome@123", "very common"], ["India@1947", "very common"],
    ["Ramesh@123", "One word"], ["Bluebird2024!", "One word"], ["SHARMA1998", "One word"], ["kzpqmxwt", "Too short"],
  ])("explains %s", (password, reason) => expect(weakness(password)).toContain(reason));
  it("spots the account's own name", () => {
    expect(weakness("Netflix#91x", ["Netflix"])).toContain("name or username");
    expect(weakness("l4kshmi.99!x", ["", "lakshmi.r"])).toContain("name or username");
    expect(weakness("Netflix#91x")).toBe("");
  });
  it.each(["correct horse battery", STRONG, "river-lamp-cotton-9", "xK9mQ2vB", "मेरीबिल्लीकालीहै", "71839264018273645091"])("leaves %s alone", (password) => expect(weakness(password)).toBe(""));
  it("never calls a generated password weak", () => {
    const o = { upper: true, lower: true, digits: true, symbols: true };
    for (let i = 0; i < 400; i++) for (const length of [12, 20]) expect(weakness(generatePassword({ ...o, length }))).toBe("");
  });
});

describe("reused passwords", () => {
  it("knows which addresses are one place", () => {
    const at = (url: string, title = "") => placeOf(pw("x", { url, title }).data);
    expect(["https://accounts.google.com/x", "mail.google.com", "google.com:443/a"].map((u) => at(u))).toEqual(["google.com", "google.com", "google.com"]);
    expect([at("https://www.amazon.co.in"), at("https://netbanking.icici.bank.in"), at("http://192.168.1.1/"), at("", " Home Router ")]).toEqual(["amazon.co.in", "bank.in", "192.168.1.1", "home router"]);
  });
  it("names the other places, not a second login on the same one", () => {
    const items = [
      pw("Gmail", { url: "mail.google.com", password: STRONG }), pw("YouTube", { url: "accounts.google.com", password: STRONG }),
      pw("Netflix", { url: "netflix.com", password: STRONG }), pw("Uber", { password: `${STRONG}x` }), pw("Empty", {}), pw("Empty too", {}),
    ];
    const h = healthOf(items);
    expect([...h].map(([id, x]) => [id, x.reused])).toEqual([["Gmail", ["Netflix"]], ["YouTube", ["Netflix"]], ["Netflix", ["YouTube"]]]);
    expect(listed(["A", "B", "C", "D"])).toBe("A, B and 2 more");
  });
  it("respects a warning that was turned off, except for a leak", () => {
    const items = [pw("a", { password: "Ramesh@123", fine: true }), pw("b", { password: "Ramesh@123" })];
    expect([...healthOf(items).keys()]).toEqual(["b"]);
    expect(healthOf(items, { on: "", times: { [mark("Ramesh@123")]: 7 } }).get("a")).toEqual({ leaked: 7, reused: [], weak: "" });
  });
});

describe("the leak check", () => {
  afterEach(() => void vi.unstubAllGlobals());
  it("sends 5 characters of the hash and nothing else, once per password", async () => {
    const hash = await sha1("password");
    expect(hash).toBe("5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8");
    const other = await sha1(STRONG);
    const asked: [string, RequestInit][] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      asked.push([url, init]);
      // Padding lines have a count of 0, and here one of them is the person's own password
      return new Response(`${"0".repeat(35)}:3\r\n${hash.slice(5)}:9545824\r\n${other.slice(5)}:0\r\n`);
    });
    const steps: number[] = [];
    const { times, failed } = await findLeaks(["password", "password", STRONG, ""], (n) => steps.push(n));
    expect([times, failed]).toEqual([{ [mark("password")]: 9545824, [mark(STRONG)]: 0 }, 0]);
    expect(steps).toEqual([0, 1, 2]);
    expect(asked.map(([u]) => u).sort()).toEqual([hash, other].map((h) => `https://api.pwnedpasswords.com/range/${h.slice(0, 5)}`).sort());
    expect(asked[0][1]).toMatchObject({ credentials: "omit", referrerPolicy: "no-referrer", headers: { "Add-Padding": "true" } });
    expect(asked[0][1].body).toBeUndefined();
  });
  it("does not call a password safe when the service did not answer", async () => {
    let n = 0;
    vi.stubGlobal("fetch", async () => (n++ ? new Response("busy", { status: 503 }) : Promise.reject(new Error("offline"))));
    expect(await findLeaks(["a", "b"], () => {})).toEqual({ times: {}, failed: 2 });
  });
});
