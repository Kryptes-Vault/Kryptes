/** Which saved passwords to change: leaked, used in several places, or easy to guess. Only the leak check goes online, and it never sends a password. */
import type { Item, PasswordData, PrefsData } from "./items";

/* ---------- easy to guess ---------- */

const COMMON = new Set(
  `password passcode pass admin administrator root user guest login welcome hello iloveyou love lovely sweetheart princess sunshine monkey dragon football
  cricket baseball superman batman master shadow michael jordan qwerty qwertyuiop asdfghjkl zxcvbnm abc abcd abcdef letmein access secret test testing temp
  changeme default google gmail facebook instagram amazon whatsapp india indian bharat mumbai delhi hyderabad bangalore chennai kolkata jaihind krishna
  ganesh ganesha hanuman shiva shivshakti omnamahshivaya om sairam sai lakshmi waheguru allah jesus mummy papa mom dad family computer internet samsung
  nokia iphone apple starwars pokemon freedom whatever trustno killer flower summer winter spring autumn monday january december`.split(/\s+/),
);
const ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm", "1234567890", "abcdefghijklmnopqrstuvwxyz"];
const LOOKALIKE: Record<string, string> = { "@": "a", "4": "a", "0": "o", "1": "i", "!": "i", "3": "e", $: "s", "5": "s", "7": "t" };
const unmask = (s: string) => s.replace(/[@401!3$57]/g, (c) => LOOKALIKE[c]);

/** How many characters are a real choice. Repeats and runs such as 1234, dcba or qwer add almost nothing. */
function choices(lower: string) {
  const step = (a: string, b: string) => {
    if (a === b) return 0;
    const row = ROWS.find((r) => r.includes(a) && r.includes(b) && Math.abs(r.indexOf(a) - r.indexOf(b)) === 1);
    return row ? row.indexOf(b) - row.indexOf(a) : null;
  };
  let n = 0;
  let before: number | null = null;
  [...lower].forEach((c, i, all) => {
    const now = i ? step(all[i - 1], c) : null;
    if (now === null || now !== before) n++;
    before = now;
  });
  return n;
}

/** Why a password is easy to guess, or "" when it is not. `about` holds words tied to the account, such as its name and username. */
export function weakness(password: string, about: string[] = []): string {
  const size = [...password].length;
  if (!size) return "";
  if (size < 8) return size === 1 ? "Only 1 character long." : `Only ${size} characters long.`;
  const lower = password.toLowerCase();
  if (/^\d+$/.test(password) && size < 16) return "Only numbers.";
  const real = choices(lower);
  if (real < 6) return "Mostly repeated or in order, like 1234.";
  // The word that is left without the numbers and symbols around it, also when written like P@ssw0rd
  const ends = /^[^a-z]+|[^a-z]+$/g;
  const words = [lower.replace(ends, ""), unmask(lower.replace(/[\d\W_]+$/, "")).replace(ends, "")];
  if (words.some((w) => COMMON.has(w)) && size < 16) return "A very common password with small changes.";
  const own = about.flatMap((a) => a.toLowerCase().split(/[^a-z]+/)).filter((w) => w.length > 3);
  if (own.some((w) => [lower, unmask(lower)].some((p) => p.includes(w) && p.length - w.length < 6))) return "Built from the name or username of this account.";
  if (size < 14 && /^[a-z]{3,10}[\W_]?\d{1,6}[\W_]{0,2}$/.test(lower) && /^(.[^A-Z]*|[^a-z]*)$/.test(password)) return "One word with numbers after it.";
  const pool = [[/[a-z]/, 26], [/[A-Z]/, 26], [/\d/, 10], [/[^A-Za-z\d]/, 33]].reduce((n, [re, k]) => n + ((re as RegExp).test(password) ? (k as number) : 0), 0);
  return real * Math.log2(pool) < 45 ? "Too short for how simple it is." : "";
}

/* ---------- used in several places ---------- */

/** accounts.google.com and mail.google.com are one place, so are two logins on it. Without an address, the name decides. */
export function placeOf({ url, title }: PasswordData) {
  try {
    const host = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(url) ? url : `https://${url}`).hostname.toLowerCase();
    if (/^[\d.]+$|:/.test(host)) return host;
    const parts = host.split(".");
    const country = parts.length > 2 && parts.at(-1)!.length === 2 && /^(co|com|gov|org|net|ac|edu|nic|gen|firm|ind|res)$/.test(parts.at(-2)!);
    return parts.slice(country ? -3 : -2).join(".");
  } catch {
    return title.trim().toLowerCase();
  }
}

/* ---------- what to show ---------- */

/** Short and one way, only used inside the encrypted settings to know which passwords the leak check has already seen. */
export function mark(password: string) {
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(password)) h = Math.imul(h ^ b, 0x01000193);
  return (h >>> 0).toString(36);
}

export type Leaks = NonNullable<PrefsData["leaks"]>;
export type Health = { leaked: number; reused: string[]; weak: string };
export const PROBLEMS = ["leaked", "reused", "weak"] as const;
export type Problem = (typeof PROBLEMS)[number];
export const has = (h: Health | undefined, p: Problem) => !!h && (p === "leaked" ? h.leaked > 0 : p === "reused" ? h.reused.length > 0 : !!h.weak);

const aboutOf = (d: PasswordData) => [d.title, d.username.split("@")[0], placeOf(d).split(".")[0]];
export const weaknessOf = (d: PasswordData) => weakness(d.password, aboutOf(d));

/** The names of other places that use the same password. */
export function alsoUsedFor(d: PasswordData, others: PasswordData[]) {
  if (!d.password) return [];
  const here = placeOf(d);
  return [...new Map(others.filter((o) => o.password === d.password && placeOf(o) !== here).map((o) => [placeOf(o), o.title])).values()];
}

/** Only passwords with something to change are in the result. A leak shows even when the other warnings are turned off. */
export function healthOf(items: Item<"password">[], leaks?: Leaks): Map<string, Health> {
  const same = new Map<string, PasswordData[]>();
  for (const { data } of items) if (data.password) same.set(data.password, [...(same.get(data.password) ?? []), data]);
  const out = new Map<string, Health>();
  for (const { id, data: d } of items) {
    if (!d.password) continue;
    const h: Health = { leaked: leaks?.times[mark(d.password)] ?? 0, reused: d.fine ? [] : alsoUsedFor(d, same.get(d.password)!), weak: d.fine ? "" : weaknessOf(d) };
    if (PROBLEMS.some((p) => has(h, p))) out.set(id, h);
  }
  return out;
}

export function listed(names: string[]) {
  const list = names.length > 3 ? [...names.slice(0, 2), `${names.length - 2} more`] : names;
  return list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list.at(-1)}` : (list[0] ?? "");
}

/* ---------- known leaks ---------- */

const RANGE = "https://api.pwnedpasswords.com/range/";
const AT_ONCE = 6;

export async function sha1(text: string) {
  const hash = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}

/**
 * How often each password appears in known leaks, from Have I Been Pwned. Only the first 5 of 40 characters of its SHA-1 hash are sent.
 * The answer lists every leaked hash that starts that way, and the comparison happens here. Padding hides which list was asked for.
 */
export async function findLeaks(passwords: string[], onStep: (done: number, of: number) => void, stop?: AbortSignal): Promise<{ times: Record<string, number>; failed: number }> {
  const todo = [...new Set(passwords)].filter(Boolean);
  const times: Record<string, number> = {};
  let next = 0;
  let done = 0;
  let failed = 0;
  onStep(0, todo.length);
  const work = async () => {
    while (next < todo.length && !stop?.aborted) {
      const password = todo[next++];
      const call = new AbortController();
      const end = () => call.abort();
      const timer = setTimeout(end, 20_000);
      stop?.addEventListener("abort", end);
      try {
        const hash = await sha1(password);
        const res = await fetch(RANGE + hash.slice(0, 5), {
          headers: { "Add-Padding": "true" }, credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store", signal: call.signal,
        });
        if (!res.ok) throw new Error(String(res.status));
        const line = (await res.text()).split("\n").find((l) => l.startsWith(hash.slice(5)));
        times[mark(password)] = line ? Number(line.split(":")[1]) || 0 : 0;
      } catch {
        failed++;
      } finally {
        clearTimeout(timer);
        stop?.removeEventListener("abort", end);
      }
      onStep(++done, todo.length);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  return { times, failed };
}
