import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { SCENES } from "./scenes";
import type { Handle } from "./stage";

/**
 * A 3D drawing. Three.js is fetched only when one comes near the screen. Until it is ready, and in
 * browsers without WebGL, `fallback` stays in its place. Drawings are decoration: say anything that
 * matters in text beside them.
 */
export function Scene3D({ name, state = "", fallback, className }: { name: keyof typeof SCENES; state?: string; fallback?: ReactNode; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const handle = useRef<Handle | null>(null);
  const latest = useRef(state);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    latest.current = state;
    handle.current?.setState(state);
  }, [state]);

  useEffect(() => {
    const el = canvas.current!;
    let gone = false;
    const near = new IntersectionObserver(
      async ([entry]) => {
        if (!entry.isIntersecting) return;
        near.disconnect();
        try {
          const [{ mount }, { SCENES }] = await Promise.all([
            import("./stage"),
            import("./scenes"),
            document.fonts.load('700 20px "Archivo Variable"', "A₹"),
            document.fonts.load('700 20px "Martian Mono Variable"', "0"),
          ]);
          if (gone) return;
          handle.current = mount(el, SCENES[name], latest.current);
          setReady(true);
        } catch (e) {
          // Usually no WebGL here. The fallback stays.
          if (import.meta.env.DEV) console.warn(`3D scene "${name}" did not start`, e);
        }
      },
      { rootMargin: "500px 0px" },
    );
    near.observe(el);
    return () => {
      gone = true;
      near.disconnect();
      handle.current?.dispose();
      handle.current = null;
    };
  }, [name]);

  return (
    <div aria-hidden data-scene={name} data-ready={ready || undefined} className={cn("relative", className)}>
      <canvas ref={canvas} className={cn("absolute inset-0 h-full w-full transition-opacity duration-500", ready ? "opacity-100" : "opacity-0")} />
      {!ready && fallback && <div className="absolute inset-0 grid place-items-center">{fallback}</div>}
    </div>
  );
}
