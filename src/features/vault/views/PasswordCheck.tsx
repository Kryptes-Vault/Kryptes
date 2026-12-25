import { useEffect, useRef, useState } from "react";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { showDate, today } from "../lib/family";
import { findLeaks, has, type Health, listed, mark, type Problem, PROBLEMS } from "../lib/health";
import type { Item } from "../lib/items";
import { Button, say } from "../ui";
import { useVault } from "../VaultContext";

const NAME: Record<Problem, [string, string]> = {
  leaked: ["Leaked", "Found in known leaks"],
  reused: ["Reused", "The same password in several places"],
  weak: ["Weak", "Easy to guess"],
};
const timesText = (n: number) => (n === 1 ? "once" : `${n.toLocaleString("en-IN")} times`);

/** What is wrong with one password, on its card. */
export function Warnings({ health, onFine, title }: { health: Health; title: string; onFine: () => void }) {
  const lines: [Problem, string][] = [];
  if (health.leaked) lines.push(["leaked", `Seen ${timesText(health.leaked)} in known leaks. Change it on the site first, then here.`]);
  if (health.reused.length) lines.push(["reused", `Also used for ${listed(health.reused)}.`]);
  if (health.weak) lines.push(["weak", health.weak]);
  return (
    <div className="mt-3 grid gap-2 border-t pt-3">
      <ul className="grid gap-2">
        {lines.map(([p, text]) => (
          <li key={p} className="flex items-start gap-2 text-sm">
            <span className={cn("w-16 shrink-0 border px-1 py-0.5 text-center text-xs font-semibold", p === "leaked" ? "border-red-700 bg-red-50 text-red-800" : "line-strong bg-accent")}>{NAME[p][0]}</span>
            <span className="min-w-0 break-words">{text}</span>
          </li>
        ))}
      </ul>
      {(health.weak || health.reused.length > 0) && (
        <button type="button" aria-label={`It is fine, stop warning about ${title}`} onClick={onFine} className="justify-self-start text-xs font-medium text-muted-foreground underline-offset-4 hover:underline">It is fine, stop warning</button>
      )}
    </div>
  );
}

export function PasswordCheck({ passwords, health, filter, onFilter }: { passwords: Item<"password">[]; health: Map<string, Health>; filter: Problem | null; onFilter: (p: Problem | null) => void }) {
  const vault = useVault();
  const [step, setStep] = useState<[number, number] | null>(null);
  // The check can take a while, and settings may change meanwhile
  const latest = useRef(vault);
  useEffect(() => void (latest.current = vault));
  const stop = useRef<AbortController>();
  useEffect(() => () => stop.current?.abort(), []);

  const { leaks } = vault.prefs;
  const count = (p: Problem) => passwords.filter((i) => has(health.get(i.id), p)).length;
  const own = passwords.map((i) => i.data.password).filter(Boolean);
  const fresh = [...new Set(own)].filter((p) => leaks?.times[mark(p)] === undefined);
  const Icon = health.size ? ShieldAlert : ShieldCheck;

  const check = async () => {
    stop.current = new AbortController();
    const { signal } = stop.current;
    setStep([0, 0]);
    try {
      const { times, failed } = await findLeaks(fresh.length ? fresh : own, (done, of) => !signal.aborted && setStep([done, of]), signal);
      if (signal.aborted) return;
      if (!Object.keys(times).length) throw new Error("Have I Been Pwned did not answer. Check your connection and try again.");
      const now = latest.current;
      const all = { ...now.prefs.leaks?.times, ...times };
      const used = new Set(now.items.flatMap((i) => (i.kind === "password" ? [mark(i.data.password)] : [])));
      await now.setPrefs({ leaks: { on: today(), times: Object.fromEntries(Object.entries(all).filter(([m]) => used.has(m))) } });
      const bad = Object.values(times).filter(Boolean).length;
      if (failed) toast.error(`${failed} could not be checked. Try again in a minute.`);
      else if (bad) toast.warning(bad === 1 ? "1 password was found in known leaks." : `${bad} passwords were found in known leaks.`);
      else toast.success("None of them were found in known leaks.");
    } catch (e) {
      if (!signal.aborted) toast.error(say(e));
    } finally {
      if (!signal.aborted) setStep(null);
    }
  };

  return (
    <section className="mb-5 border" aria-labelledby="kl-check">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b px-4 py-3">
        <h2 id="kl-check" className="flex items-center gap-2 font-bold"><Icon aria-hidden className="tint h-4 w-4" /> Password check</h2>
        <p className="text-sm text-muted-foreground">{health.size ? `${health.size} of ${passwords.length} to change` : "Nothing weak or reused"}</p>
      </div>
      <div className="grid grid-cols-3 divide-x border-b">
        {PROBLEMS.map((p) => {
          const n = count(p);
          const unknown = p === "leaked" && !leaks;
          return (
            <button
              key={p} type="button" disabled={!n && filter !== p} aria-pressed={filter === p} title={NAME[p][1]} onClick={() => onFilter(filter === p ? null : p)}
              className={cn("px-3 py-3 text-left", filter === p ? "bg-[hsl(var(--btn))] text-[hsl(var(--btn-ink))]" : n > 0 && "hover:bg-accent")}
            >
              <span className={cn("block text-2xl font-bold tabular-nums", p === "leaked" && n > 0 && filter !== p && "text-red-800", !n && "text-muted-foreground")}>{unknown ? "–" : n}</span>
              <span className="block text-sm font-medium">{NAME[p][0]}</span>
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3">
        <p role="status" className="min-w-[14rem] flex-1 text-sm leading-relaxed text-muted-foreground">
          {step ? `Checking ${step[0]} of ${step[1]}. Keep this page open.`
            : leaks ? `Leaks checked on ${showDate(leaks.on)}.${fresh.length ? ` ${fresh.length === 1 ? "1 password is" : `${fresh.length} passwords are`} not checked yet.` : ""}`
            : "See if any were in a known leak. Your passwords stay here: for each one, only the first 5 characters of a scrambled code go to Have I Been Pwned, a free leak checker."}
        </p>
        <Button tone={leaks && !fresh.length ? "line" : "solid"} busy={!!step} disabled={!own.length} onClick={() => void check()}>{!leaks ? "Check for leaks" : fresh.length ? "Check new ones" : "Check again"}</Button>
      </div>
    </section>
  );
}
