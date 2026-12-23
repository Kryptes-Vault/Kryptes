import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { SHEETS } from "./sheet";

/** The bar that follows the reader and marks the sheet being read */
export function SheetIndex() {
  const [active, setActive] = useState("");
  const list = useRef<HTMLElement>(null);

  useEffect(() => {
    const spy = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setActive(e.target.id)),
      { rootMargin: "-45% 0px -55% 0px" },
    );
    document.querySelectorAll("[data-spy]").forEach((el) => spy.observe(el));
    return () => spy.disconnect();
  }, []);

  // On narrow screens the bar scrolls sideways: keep the current sheet in view
  useEffect(() => {
    const bar = list.current;
    const link = bar?.querySelector<HTMLElement>("[aria-current]");
    if (bar && link) bar.scrollTo({ left: link.offsetLeft - bar.clientWidth / 2 + link.clientWidth / 2, behavior: "smooth" });
  }, [active]);

  return (
    <div data-sheet="orange" className="sticky top-0 z-40 flex h-12 items-center gap-3 border-b border-foreground pl-3 pr-3 md:px-6">
      <span className="caps hidden shrink-0 text-muted-foreground xl:block">Sheet index</span>
      <nav ref={list} aria-label="Sheet index" className="relative flex h-full min-w-0 flex-1 overflow-x-auto [scrollbar-width:none]">
        {SHEETS.map((s) => (
          <a
            key={s.id}
            href={`#${s.id}`}
            aria-current={active === s.id ? "location" : undefined}
            className={cn("flex h-full shrink-0 items-center gap-2 border-b-[3px] px-3 text-sm transition-colors hover:bg-accent", active === s.id ? "border-foreground font-semibold" : "border-transparent text-muted-foreground")}
          >
            <span className="mono text-[11px]">{s.no}</span>{s.label}
          </a>
        ))}
      </nav>
      <a href="#signup" className="btn btn-sm shrink-0">Create vault</a>
    </div>
  );
}
