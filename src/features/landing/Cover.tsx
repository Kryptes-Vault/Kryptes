import { useState } from "react";
import { Link } from "react-router-dom";
import { FileText, KeyRound, Link2, Lock, LockOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import { SignUp } from "./SignUp";
import { Scene3D } from "./three/Scene3D";
import { Cell, Mark, Num, SHEETS } from "./sheet";

const ITEMS = [
  { icon: KeyRound, name: "Password", open: "maple-Train-72-orbit", shut: "q8Vd0x+R7mZk2LhT" },
  { icon: FileText, name: "Document", open: "passport.pdf", shut: "Jw3/9sYpN1cXuE5g" },
  { icon: Link2, name: "Shared note", open: "Wi-Fi: sunflower", shut: "tB6+HfQa4KzP0rMv" },
];

/** Padlock K1. The shackle swings on its left leg. */
function Padlock({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 64 72" className="tint h-16 w-14 overflow-visible" aria-hidden>
      <path
        d="M18 34 V20 a14 14 0 0 1 28 0 V34"
        fill="none" stroke="currentColor" strokeWidth={3.5}
        style={{ transformOrigin: "18px 34px", transform: open ? "translateY(-7px) rotate(-24deg)" : "none", transition: "transform 420ms cubic-bezier(0.16,1,0.3,1)" }}
      />
      <rect x={8} y={34} width={48} height={34} fill="hsl(var(--background))" stroke="currentColor" strokeWidth={2} />
      <rect x={12} y={38} width={40} height={26} fill="none" stroke="hsl(var(--border))" />
      <circle cx={32} cy={48} r={3.5} fill="currentColor" />
      <path d="M32 49 V58" stroke="currentColor" strokeWidth={3} />
    </svg>
  );
}

/** A run of line between two boxes: level on wide screens, upright on phones */
function Run({ children, n }: { children?: React.ReactNode; n?: number }) {
  return (
    <div className="relative flex min-h-[13rem] flex-col items-center justify-center md:min-h-0">
      <svg aria-hidden className="tint absolute inset-0 h-full w-full" preserveAspectRatio="none" viewBox="0 0 100 100">
        <path d="M0 50 H100" stroke="currentColor" strokeWidth={2} vectorEffect="non-scaling-stroke" className="flow hidden md:block" />
        <path d="M50 0 V100" stroke="currentColor" strokeWidth={2} vectorEffect="non-scaling-stroke" className="flow md:hidden" />
      </svg>
      {children}
      {n && <Num n={n} className="tint absolute right-1 top-3 bg-background md:left-3 md:right-auto md:top-1" />}
    </div>
  );
}

function Box({ title, note, n, children }: { title: string; note: string; n?: number; children: React.ReactNode }) {
  return (
    <div className="relative border border-foreground bg-card p-[5px]">
      <div className="h-full border p-3">
        <div className="caps text-muted-foreground">{note}</div>
        <div className="mt-0.5 text-base font-semibold">{title}</div>
        <ul className="mt-3 border-t">{children}</ul>
      </div>
      {n && <Num n={n} className="tint absolute -right-3 -top-3 bg-background" />}
    </div>
  );
}

function Drawing({ open }: { open: boolean }) {
  return (
    <div className="grid px-5 py-7 md:grid-cols-[minmax(0,1fr)_12rem_minmax(0,1fr)] md:px-7 md:py-9">
      <Box title="Your device" note="You are here">
        {ITEMS.map(({ icon: Icon, name, open: plain, shut }) => (
          <li key={name} className="flex h-14 items-center gap-3 border-b last:border-b-0">
            <Icon aria-hidden className="tint h-4 w-4 shrink-0" />
            <span className="min-w-0">
              <span className="block text-[13px] text-muted-foreground">{name}</span>
              <span key={String(open)} className={cn("settle block truncate text-sm", open ? "font-semibold" : "mono text-[12px]")}>{open ? plain : shut}</span>
            </span>
          </li>
        ))}
      </Box>
      <Run n={1}>
        <Scene3D name="padlock" state={open ? "open" : "shut"} className="h-52 w-full md:h-60" fallback={<div className="bg-background px-1 py-1.5"><Padlock open={open} /></div>} />
      </Run>
      <Box title="Kryptes storage" note="Our side" n={2}>
        {ITEMS.map(({ name, shut }) => (
          <li key={name} className="flex h-14 items-center gap-3 border-b last:border-b-0">
            <Lock aria-hidden className="tint h-4 w-4 shrink-0" />
            <span className="mono truncate text-[12px]">{shut}</span>
          </li>
        ))}
      </Box>
    </div>
  );
}

const NOTES = [
  "K1 is your key. It is made from your master password, on your device.",
  "Storage only ever holds the scrambled version, whether your vault is open or shut.",
];

export function Cover() {
  const [open, setOpen] = useState(false);
  return (
    <div data-sheet="orange" className="relative p-2 md:p-3">
      <div className="grid-paper relative border-[1.5px] border-foreground">
        <span aria-hidden className="pointer-events-none absolute inset-[5px] border" />
        <div aria-hidden className="pointer-events-none absolute inset-x-6 top-0 hidden h-5 grid-cols-6 md:grid">
          {[..."ABCDEF"].map((l) => (
            <span key={l} className="caps flex items-center justify-center border-l !text-[10px] text-muted-foreground first:border-l-0">{l}</span>
          ))}
        </div>
        <div aria-hidden className="pointer-events-none absolute inset-y-6 left-0 hidden w-5 grid-rows-4 md:grid">
          {[1, 2, 3, 4].map((n) => (
            <span key={n} className="caps flex items-center justify-center border-t !text-[10px] text-muted-foreground first:border-t-0">{n}</span>
          ))}
        </div>

        <div className="relative md:pl-5 md:pt-5">
          <header className="flex items-center justify-between gap-3 border-b px-4 py-3 md:px-6">
            <Link to="/" aria-label="Kryptes home"><Mark /></Link>
            <nav aria-label="Sections" className="hidden items-center lg:flex">
              {SHEETS.map((s) => (
                <a key={s.id} href={`#${s.id}`} className="rounded-sm px-2.5 py-2 text-sm text-muted-foreground transition-colors hover:bg-accent xl:px-3">{s.label}</a>
              ))}
            </nav>
            <div className="flex items-center gap-1 sm:gap-2">
              <Link to="/auth" className="whitespace-nowrap rounded-sm px-2.5 py-2 text-sm font-medium hover:bg-accent sm:px-3">Sign in</Link>
              <a href="#signup" className="btn btn-sm whitespace-nowrap">Create vault</a>
            </div>
          </header>

          <div className="grid lg:grid-cols-[minmax(0,1fr)_360px]">
            <div className="min-w-0 px-4 pb-7 pt-7 md:px-8 md:pt-9">
              <h1 className="display text-[clamp(2.4rem,5.3vw,5.4rem)] !font-black !leading-[0.93]">
                Everything you'd hate to lose. <span className="tint inline-block">In one vault.</span>
              </h1>
              <p className="mt-5 max-w-[58ch] text-[17px] leading-relaxed text-muted-foreground md:text-lg">
                Kryptes keeps your passwords, documents, cards, money and 2FA codes together. Passwords and documents are
                locked on your device before they reach us.
              </p>

              <div data-sheet="white" className="mt-7 border">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-2.5">
                  <span className="caps text-muted-foreground">Example vault</span>
                  <button type="button" aria-pressed={open} onClick={() => setOpen((v) => !v)} className="btn btn-sm">
                    {open ? <Lock className="h-4 w-4" /> : <LockOpen className="h-4 w-4" />}
                    {open ? "Lock the vault" : "Turn key K1 to unlock"}
                  </button>
                </div>
                <Drawing open={open} />
                <p aria-live="polite" className="border-t px-4 py-2.5 text-sm text-muted-foreground">
                  {open ? "Unlocked on your device. Look at storage: nothing there changed." : "Locked. Neither side can be read."}
                </p>
              </div>

              <ol className="mt-6 grid gap-4 text-[15px] leading-snug md:grid-cols-2 md:gap-8">
                {NOTES.map((t, i) => (
                  <li key={t} className="flex gap-3"><Num n={i + 1} /><span className="text-muted-foreground">{t}</span></li>
                ))}
              </ol>
            </div>

            <aside id="signup" data-sheet="white" className="relative flex scroll-mt-14 flex-col">
              <div className="grid grid-cols-2">
                <Cell k="Project" className="border-r">Your vault</Cell>
                <Cell k="Owner">You</Cell>
              </div>
              <div className="flex-1 px-4 py-6 md:px-5">
                <div className="lg:sticky lg:top-16"><SignUp /></div>
              </div>
              <div className="grid grid-cols-3 border-t">
                <Cell k="Sheet" className="border-b-0 border-r">S-00</Cell>
                <Cell k="Cipher" className="border-b-0 border-r">AES-256</Cell>
                <Cell k="Source" className="border-b-0">Public</Cell>
              </div>
            </aside>
          </div>
        </div>
      </div>
    </div>
  );
}
