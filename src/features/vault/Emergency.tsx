/** The owner's side of emergency access: making the sheet, seeing that it is in use, and stopping it. */
import { useState } from "react";
import { createPortal } from "react-dom";
import { Printer } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { type Emergency, opensAt, type Scope, SCOPES, showTime, WAITS } from "./lib/emergency";
import { save } from "./lib/transfer";
import { Button, Confirm, Field, Form, Modal, Pick, Problem, SecretField, useJob } from "./ui";
import { useVault } from "./VaultContext";

const days = (n: number) => (n === 1 ? "1 day" : `${n} days`);

type Made = { code: string; name: string; scope: Scope; wait: number };
const steps = ({ name, wait }: Made) => [
  `Open ${window.location.origin}/emergency on a phone or computer. You do not need an account.`,
  "Type the key printed on this sheet.",
  `Ask to open the vault. ${name} gets an email and has ${days(wait)} to stop it.`,
  `After ${days(wait)}, open the same page and type the key again.`,
];
const keep = "Keep this sheet with your will or in a locker. Whoever has it can ask to open the vault. If it is lost, cancel it in Kryptes under Family file.";

/** Lives outside the app so that printing can hide everything else. */
const Paper = (m: Made) =>
  createPortal(
    <div className="kl kl-paper">
      <p style={{ fontSize: "20pt", fontWeight: 800 }}>Kryptes emergency sheet</p>
      <p style={{ marginTop: "4pt" }}>For the family of <b>{m.name}</b>. Made on {new Date().toLocaleDateString("en-IN", { dateStyle: "long" })}.</p>
      <p style={{ marginTop: "18pt" }}>If something has happened to {m.name}, this sheet lets you see what they saved for you: {SCOPES[m.scope].charAt(0).toLowerCase() + SCOPES[m.scope].slice(1)}.</p>
      <p className="mono" style={{ margin: "18pt 0", border: "1.5pt solid #000", padding: "16pt", textAlign: "center", fontSize: "15pt", lineHeight: 1.7 }}>{m.code}</p>
      <ol style={{ listStyle: "decimal", paddingLeft: "18pt" }}>{steps(m).map((s) => <li key={s} style={{ marginBottom: "8pt" }}>{s}</li>)}</ol>
      <p style={{ marginTop: "14pt" }}>The key uses no letter O, I, L or U. What looks like an O is a zero, and what looks like an I is a one.</p>
      <p style={{ marginTop: "18pt", borderTop: "1pt solid #000", paddingTop: "10pt" }}>{keep}</p>
    </div>,
    document.body,
  );

function SetUp({ replacing, onClose }: { replacing: boolean; onClose: () => void }) {
  const vault = useVault();
  const { user } = useAuth();
  const job = useJob();
  const [name, setName] = useState<string>(user?.user_metadata?.full_name || user?.user_metadata?.name || "");
  const [scope, setScope] = useState<Scope>("family");
  const [wait, setWait] = useState(7);
  const [password, setPassword] = useState("");
  const [made, setMade] = useState<Made | null>(null);
  const [kept, setKept] = useState(false);

  if (made)
    return (
      <Modal title="Print your emergency sheet" note="The key is shown only now. If you lose it, make a new sheet." onClose={onClose}>
        <div className="grid gap-4 text-sm leading-relaxed">
          <p className="mono select-all break-words border border-dashed line-strong bg-accent p-4 text-center text-[15px] leading-7">{made.code}</p>
          <ol className="grid list-decimal gap-1.5 pl-5">{steps(made).map((s) => <li key={s}>{s}</li>)}</ol>
          <div className="flex gap-2">
            <Button className="flex-1" onClick={() => window.print()}><Printer className="h-4 w-4" /> Print</Button>
            <Button tone="line" className="flex-1" onClick={() => save(`Kryptes emergency sheet\n\nFor the family of ${made.name}\n\nKey: ${made.code}\n\n${steps(made).map((s, i) => `${i + 1}. ${s}`).join("\n")}\n\n${keep}\n`, "kryptes-emergency-sheet.txt")}>Download</Button>
          </div>
          <p className="text-muted-foreground">Give it to someone you trust, or keep it where your family will look. We sent you an email like the one you would get if someone used it. Check that it did not go to spam.</p>
          <label className="flex items-start gap-2.5">
            <input type="checkbox" checked={kept} onChange={(e) => setKept(e.target.checked)} className="mt-0.5 h-[18px] w-[18px] accent-[hsl(var(--tint))]" />
            I have printed or saved the sheet.
          </label>
          <Button disabled={!kept} onClick={onClose}>Done</Button>
        </div>
        <Paper {...made} />
      </Modal>
    );

  return (
    <Modal title={replacing ? "Make a new emergency sheet" : "Set up emergency access"} note={replacing ? "The old sheet stops working right away." : undefined} onClose={onClose}>
      <Form
        submit="Make the sheet" busy={job.busy} error={job.error} onCancel={onClose}
        onSubmit={() =>
          void job.run(async () => {
            if (!name.trim()) throw new Error("Type the name your family knows you by.");
            setMade({ code: await vault.makeSheet(password, scope, wait), name: name.trim(), scope, wait });
          })
        }
      >
        <Field label="Your name, as printed on the sheet" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} hint="Printed on this device. It is not sent to us." />
        <Pick label="What they can see" options={Object.entries(SCOPES) as [string, string][]} value={scope} onChange={(e) => setScope(e.target.value as Scope)} />
        <Pick label="How long they must wait" options={WAITS.map((d) => [String(d), days(d)] as [string, string])} value={String(wait)} onChange={(e) => setWait(Number(e.target.value))} />
        <p className="text-sm text-muted-foreground">Choose a wait longer than you would ever go without checking your email.</p>
        <SecretField label="Master password" mono={false} required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </Form>
    </Modal>
  );
}

function Stop({ row, onClose }: { row: Emergency; onClose: () => void }) {
  const vault = useVault();
  const [cancel, setCancel] = useState(false);
  return (
    <Confirm
      title="Stop this request?" action="Stop it" onClose={onClose}
      onConfirm={async () => {
        await vault.stopSheet(cancel);
        toast.success(cancel ? "Stopped. The sheet no longer works." : "Stopped. Your vault stays closed.");
      }}
    >
      <p>{row.opened_at ? "They will not be able to open it again. They may already have copied what they saw, so change the passwords and cards that matter." : "Your vault will not open to them."}</p>
      <label className="mt-4 flex items-start gap-2.5">
        <input type="checkbox" checked={cancel} onChange={(e) => setCancel(e.target.checked)} className="mt-0.5 h-[18px] w-[18px] accent-[hsl(var(--tint))]" />
        Also cancel the sheet. Choose this if you do not know who asked. Otherwise they can ask again after a day.
      </label>
    </Confirm>
  );
}

/** Shown on every screen while someone is waiting or already inside. */
export function EmergencyBanner() {
  const { emergency: row } = useVault();
  const [stopping, setStopping] = useState(false);
  if (!row?.requested_at) return null;
  const open = opensAt(row) <= new Date();
  return (
    <>
      <div role="alert" className="mb-6 flex flex-wrap items-center justify-between gap-3 border border-red-700 bg-red-50 px-4 py-3 text-red-900">
        <div className="min-w-0 max-w-[62ch] text-sm leading-relaxed">
          <h2 className="font-bold">{row.opened_at ? "Your vault was opened with your emergency sheet" : "Someone used your emergency sheet"}</h2>
          <p>They asked on {showTime(row.requested_at)}. {open ? "The wait is over, so they can open your vault." : `Your vault opens to them on ${showTime(opensAt(row))}, unless you stop it.`}</p>
        </div>
        <Button tone="danger" onClick={() => setStopping(true)}>Stop it</Button>
      </div>
      {stopping && <Stop row={row} onClose={() => setStopping(false)} />}
    </>
  );
}

export function EmergencyPanel() {
  const vault = useVault();
  const row = vault.emergency;
  const [doing, setDoing] = useState<"setup" | "cancel" | null>(null);
  const close = () => setDoing(null);
  return (
    <section className="border" aria-labelledby="kl-emergency">
      <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-5">
        <div className="min-w-0 max-w-[62ch] text-sm leading-relaxed">
          <h2 id="kl-emergency" className="text-base font-bold">Emergency access{row && <span className="ml-2 border line-strong bg-accent px-2 py-0.5 text-xs font-semibold">On</span>}</h2>
          <p className="mt-0.5 text-muted-foreground">
            {row
              ? `Your sheet, made on ${new Date(row.created_at).toLocaleDateString("en-IN", { dateStyle: "long" })}, opens this after a wait of ${days(row.wait_days)}: ${SCOPES[row.scope].charAt(0).toLowerCase() + SCOPES[row.scope].slice(1)}.`
              : "Print a sheet that lets your family open this file if something happens to you. If anyone uses it, you get an email and have days to stop it."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {row && <Button tone="line" onClick={() => setDoing("cancel")}>Cancel the sheet</Button>}
          <Button tone={row ? "line" : "solid"} disabled={row === undefined} onClick={() => setDoing("setup")}>{row ? "Make a new sheet" : "Set up"}</Button>
        </div>
      </div>
      {vault.emergencyError && <div className="px-4 pb-4 sm:px-5"><Problem>{vault.emergencyError}</Problem></div>}
      {doing === "setup" && <SetUp replacing={!!row} onClose={close} />}
      {doing === "cancel" && (
        <Confirm title="Cancel the emergency sheet?" action="Cancel the sheet" onClose={close} onConfirm={() => vault.stopSheet(true)}>
          The printed sheet stops working right away, and your family has no way in until you make a new one.
        </Confirm>
      )}
    </section>
  );
}
