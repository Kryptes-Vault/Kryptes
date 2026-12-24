/** Small shared pieces for the vault screens, drawn in the same style as the landing sheets. */
import { type ComponentProps, type FormEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import * as RadixDialog from "@radix-ui/react-dialog";
import { Check, Copy, Eye, EyeOff, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export const say = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again.");

/** Runs one async job at a time and keeps its error to show beside the form. */
export function useJob() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (work: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    setError("");
    try {
      await work();
      if (done) toast.success(done);
      return true;
    } catch (e) {
      setError(say(e));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, setError, run };
}

/** Copies, then empties the clipboard after 45 seconds if this page is still in front. */
export async function copySecret(value: string, what: string) {
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    return void toast.error("Your browser blocked copying. Select the text and copy it yourself.");
  }
  toast.success(`${what} copied. The clipboard clears in 45 seconds.`);
  setTimeout(() => {
    if (document.hasFocus()) navigator.clipboard.writeText("").catch(() => {});
  }, 45_000);
}

export function Button({ tone = "solid", busy, className, children, ...rest }: ComponentProps<"button"> & { tone?: "solid" | "line" | "danger"; busy?: boolean }) {
  return (
    <button type="button" {...rest} disabled={busy || rest.disabled} className={cn("btn btn-sm", tone === "line" && "btn-line", tone === "danger" && "btn-danger", className)}>
      {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export function IconButton({ label, className, ...rest }: ComponentProps<"button"> & { label: string }) {
  return (
    <button type="button" aria-label={label} title={label} {...rest} className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-[2px] text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40", className)} />
  );
}

export function Field({ label, hint, className, children, ...rest }: ComponentProps<"input"> & { label: string; hint?: ReactNode }) {
  const id = useId();
  return (
    <div className={cn("grid gap-1.5", className)}>
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <input id={id} className="field" autoComplete="off" aria-describedby={hint ? `${id}-hint` : undefined} {...rest} />
      {hint && <p id={`${id}-hint`} className="text-[13px] leading-snug text-muted-foreground">{hint}</p>}
      {children}
    </div>
  );
}

export function SecretField({ label, hint, mono = true, ...rest }: Omit<ComponentProps<typeof Field>, "type"> & { mono?: boolean }) {
  const id = useId();
  const [show, setShow] = useState(false);
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <div className="relative">
        <input id={id} autoComplete="off" {...rest} type={show ? "text" : "password"} className={cn("field !pr-12", mono && show && "mono !text-sm")} />
        <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide what you typed" : "Show what you typed"} className="absolute right-0 top-0 grid h-11 w-11 place-items-center text-muted-foreground hover:text-foreground">
          {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
      {hint && <p className="text-[13px] leading-snug text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function Area({ label, ...rest }: ComponentProps<"textarea"> & { label: string }) {
  const id = useId();
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <textarea id={id} rows={3} {...rest} className="field !h-auto resize-y py-2.5" />
    </div>
  );
}

export function Pick({ label, options, hideLabel, className, ...rest }: ComponentProps<"select"> & { label: string; hideLabel?: boolean; options: (string | [string, string])[] }) {
  const id = useId();
  return (
    <div className={cn("grid gap-1.5", className)}>
      <label htmlFor={id} className={hideLabel ? "sr-only" : "text-sm font-medium"}>{label}</label>
      <select id={id} className="field" {...rest}>
        {options.map((o) => {
          const [value, text] = typeof o === "string" ? [o, o] : o;
          return <option key={value} value={value}>{text}</option>;
        })}
      </select>
    </div>
  );
}

export const Problem = ({ children }: { children: ReactNode }) =>
  children ? <p role="alert" className="border border-red-700 bg-red-50 px-3 py-2 text-sm font-medium text-red-800">{children}</p> : null;

/** The part of the screen that is not under a phone's keyboard. Zooming in changes the height too, so that is taken out. */
function useVisible() {
  const [box, setBox] = useState<{ top: number; height: number } | null>(null);
  useEffect(() => {
    const v = window.visualViewport;
    if (!v) return;
    const look = () => {
      const height = v.height * v.scale;
      setBox(v.scale < 1.05 && window.innerHeight - height > 120 ? { top: v.offsetTop, height } : null);
    };
    look();
    v.addEventListener("resize", look);
    v.addEventListener("scroll", look);
    return () => {
      v.removeEventListener("resize", look);
      v.removeEventListener("scroll", look);
    };
  }, []);
  return box && { top: box.top + box.height / 2, maxHeight: box.height - 16 };
}

/** With `guard`, closing asks first once something was typed. */
export function Modal({ title, note, onClose, children, wide, guard }: { title: string; note?: ReactNode; onClose: () => void; children: ReactNode; wide?: boolean; guard?: boolean }) {
  const typed = useRef(false);
  const [asking, setAsking] = useState(false);
  const visible = useVisible();
  return (
    <RadixDialog.Root open onOpenChange={(o) => !o && (guard && typed.current ? setAsking(true) : onClose())}>
      <RadixDialog.Portal>
        <div className="kl">
          <RadixDialog.Overlay className="fixed inset-0 z-[90] bg-[hsl(20_45%_9%/0.55)]" />
          <RadixDialog.Content
            data-sheet="white"
            aria-describedby={undefined}
            onInteractOutside={(e) => e.preventDefault()}
            onInput={() => (typed.current = true)}
            style={visible ?? undefined}
            className={cn("fixed left-1/2 top-1/2 z-[91] max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto border shadow-xl", wide ? "max-w-3xl" : "max-w-lg")}
          >
            <div className="sticky top-0 z-10 bg-background">
              <div className="flex items-start justify-between gap-4 border-b px-5 py-4">
                <div>
                  <RadixDialog.Title className="text-lg font-bold [font-stretch:108%]">{title}</RadixDialog.Title>
                  {note && <p className="mt-0.5 text-sm text-muted-foreground">{note}</p>}
                </div>
                <RadixDialog.Close asChild>
                  <IconButton label="Close" className="-mr-2 -mt-1"><X className="h-4 w-4" /></IconButton>
                </RadixDialog.Close>
              </div>
              {asking && (
                <div role="alertdialog" aria-label="Close without saving?" className="flex flex-wrap items-center justify-between gap-3 border-b bg-accent px-5 py-3">
                  <p className="text-sm font-medium">Close without saving?</p>
                  <div className="flex gap-2">
                    <Button tone="line" autoFocus onClick={() => setAsking(false)}>Keep editing</Button>
                    <Button tone="danger" onClick={onClose}>Close</Button>
                  </div>
                </div>
              )}
            </div>
            <div className="p-5">{children}</div>
          </RadixDialog.Content>
        </div>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

/** A form with its error and its two buttons, used by every add and edit dialog. */
export function Form({ children, onSubmit, onCancel, submit, busy, error }: { children: ReactNode; onSubmit: () => void; onCancel?: () => void; submit: string; busy: boolean; error: string }) {
  return (
    <form
      className="grid gap-4"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        if (!busy) onSubmit();
      }}
    >
      {children}
      {/* In a dialog this stays in view, so Save is never below the fold or under a keyboard */}
      <div className="grid gap-3 pt-1 [[role=dialog]_&]:sticky [[role=dialog]_&]:bottom-0 [[role=dialog]_&]:-mx-5 [[role=dialog]_&]:-mb-5 [[role=dialog]_&]:border-t [[role=dialog]_&]:bg-background [[role=dialog]_&]:px-5 [[role=dialog]_&]:py-3">
        <Problem>{error}</Problem>
        <div className="flex justify-end gap-2">
          {onCancel && <Button tone="line" onClick={onCancel}>Cancel</Button>}
          <Button type="submit" busy={busy}>{submit}</Button>
        </div>
      </div>
    </form>
  );
}

export function Confirm({ title, children, action, onConfirm, onClose }: { title: string; children: ReactNode; action: string; onConfirm: () => Promise<unknown>; onClose: () => void }) {
  const job = useJob();
  return (
    <Modal title={title} onClose={onClose}>
      <div className="grid gap-4 text-sm leading-relaxed">
        <div>{children}</div>
        <Problem>{job.error}</Problem>
        <div className="flex justify-end gap-2">
          <Button tone="line" onClick={onClose}>Cancel</Button>
          <Button tone="danger" busy={job.busy} onClick={async () => (await job.run(onConfirm)) && onClose()}>{action}</Button>
        </div>
      </div>
    </Modal>
  );
}

export function Head({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-[1.75rem] font-extrabold leading-tight tracking-tight [font-stretch:112%]">{title}</h1>
        {children && <p className="mt-1 max-w-[60ch] text-sm text-muted-foreground">{children}</p>}
      </div>
      {action && <div className="flex flex-wrap gap-2">{action}</div>}
    </div>
  );
}

export function Empty({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="grid-paper grid place-items-center border border-dashed line-strong px-6 py-14 text-center">
      <div className="max-w-sm">
        <h2 className="text-lg font-bold">{title}</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{children}</p>
        {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
      </div>
    </div>
  );
}

export function Tabs<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: NoInfer<T>) => void; options: [NoInfer<T>, string, number?][] }) {
  return (
    <div role="group" aria-label={label} className="mb-5 flex gap-1 overflow-x-auto border-b">
      {options.map(([id, text, n]) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)} className={cn("-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium", value === id ? "border-[hsl(var(--tint))] text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
          {text}
          {n !== undefined && <span className="ml-1.5 text-muted-foreground">{n}</span>}
        </button>
      ))}
    </div>
  );
}

/** One line of a record: its value, hidden until asked for, with a copy button. */
export function Line({ label, value, secret, onReveal, onCopy }: { label: string; value: string; secret?: boolean; onReveal?: () => void; onCopy?: () => void }) {
  const [show, setShow] = useState(!secret);
  const [done, setDone] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  if (!value) return null;
  return (
    <div className="flex min-h-10 items-center gap-1">
      <div className="min-w-0 flex-1">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className={cn("truncate text-sm", secret && "mono !text-[13px]")}>{show ? value : "••••••••••"}</div>
      </div>
      {secret && (
        <IconButton
          label={show ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          onClick={() => {
            if (!show) onReveal?.();
            setShow(!show);
          }}
        >
          {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </IconButton>
      )}
      <IconButton
        label={`Copy ${label.toLowerCase()}`}
        onClick={() => {
          void copySecret(value, label);
          onCopy?.();
          setDone(true);
          timer.current = window.setTimeout(() => setDone(false), 1500);
        }}
      >
        {done ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
      </IconButton>
    </div>
  );
}

/** A letter instead of a fetched logo: asking a logo service would tell it which accounts someone has. */
export function Mark({ name }: { name: string }) {
  return (
    <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center border line-strong bg-accent text-base font-bold tint">
      {(name.trim()[0] ?? "?").toUpperCase()}
    </span>
  );
}

export const openFile = (accept: string, multiple = false) =>
  new Promise<File[]>((done) => {
    const input = Object.assign(document.createElement("input"), { type: "file", accept, multiple, hidden: true });
    const end = (files: File[]) => (input.remove(), done(files));
    input.onchange = () => end([...(input.files ?? [])]);
    input.oncancel = () => end([]);
    // Safari can forget an input that is not on the page before the person has chosen
    document.body.append(input);
    input.click();
  });
