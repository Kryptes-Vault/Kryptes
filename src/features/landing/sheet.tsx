import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type Tone = "orange" | "white";

/** Every sheet after the cover, in order. The index bar, the cover's menu and the title blocks all read this. */
export const SHEETS = [
  { id: "vault", no: "S-01", label: "Vault" },
  { id: "passwords", no: "S-02", label: "Passwords" },
  { id: "documents", no: "S-03", label: "Documents" },
  { id: "cards", no: "S-04", label: "Cards" },
  { id: "finance", no: "S-05", label: "Finance" },
  { id: "codes", no: "S-06", label: "2FA codes" },
  { id: "sharing", no: "S-07", label: "Sharing" },
  { id: "trust", no: "S-08", label: "Trust" },
] as const;

export type SheetId = (typeof SHEETS)[number]["id"];

export function Cell({ k, children, className }: { k: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0 border-b px-4 py-2.5", className)}>
      <div className="caps !text-[10px] text-muted-foreground">{k}</div>
      <div className="mt-0.5 text-sm font-medium">{children}</div>
    </div>
  );
}

export function Num({ n, className }: { n: number; className?: string }) {
  return (
    <span className={cn("mono grid h-6 w-6 shrink-0 place-items-center rounded-full border border-current text-[11px] font-semibold", className)}>
      {n}
    </span>
  );
}

export function Head({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="max-w-2xl">
      <h2 className="display text-[clamp(2rem,4.2vw,3.5rem)]">{title}</h2>
      <p className="mt-5 max-w-[58ch] text-[17px] leading-relaxed text-muted-foreground">{children}</p>
    </div>
  );
}

/** A white framed box with a caption strip, on either colour of sheet. `action` sits at the right of the strip. */
export function Panel({ label, action, children, className }: { label: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div data-sheet="white" className={cn("min-w-0 border", className)}>
      <div className="flex min-h-[3.25rem] flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b px-4 py-2">
        <span className="caps text-muted-foreground">{label}</span>
        {action}
      </div>
      {children}
    </div>
  );
}

/** One numbered sheet, with its title block drawn in the corner. `building` marks a feature that is not finished yet. */
export function Sheet({ id, tone, title, building, children }: { id: SheetId; tone: Tone; title: string; building?: boolean; children: ReactNode }) {
  const { no } = SHEETS.find((s) => s.id === id)!;
  return (
    <section id={id} data-sheet={tone} data-spy className="grid-paper scroll-mt-12 border-t outline-none">
      <div className="mx-auto max-w-7xl px-5 pb-10 pt-20 md:px-10 md:pb-12 md:pt-28">
        {children}
        <div className="mt-14 flex justify-end">
          <div data-sheet="white" className={cn("grid w-full border", building ? "max-w-[480px] grid-cols-[minmax(0,1fr)_116px_76px]" : "max-w-[380px] grid-cols-[minmax(0,1fr)_84px]")}>
            <Cell k="Title" className="border-b-0 border-r">{title}</Cell>
            {building && <Cell k="Status" className="border-b-0 border-r">In progress</Cell>}
            <Cell k="Sheet" className="border-b-0">{no}</Cell>
          </div>
        </div>
      </div>
    </section>
  );
}

export const Mark = ({ className }: { className?: string }) => (
  <span className="flex items-center gap-2.5">
    <img src="/kryptes-mark.webp" alt="" width={44} height={44} className={cn("h-11 w-11 rounded-full", className)} />
    <span className="text-lg font-bold tracking-[-0.02em] [font-stretch:115%]">Kryptes</span>
  </span>
);
