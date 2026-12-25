/** What stands between signing in and the open vault: the account's second step, first-time setup, and unlocking. */
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { Fingerprint, Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { weakness } from "./lib/health";
import { savedPasskey } from "./lib/passkey";
import { save } from "./lib/transfer";
import { Button, copySecret, Field, Form, Problem, SecretField, useJob } from "./ui";
import { useVault } from "./VaultContext";

function Frame({ title, children, onSignOut }: { title: string; children: ReactNode; onSignOut?: () => void }) {
  return (
    <div className="kl">
      <main data-sheet="orange" className="grid-paper grid min-h-dvh place-items-center px-4 py-10">
        <div className="w-full max-w-md">
          <div className="mb-4 flex items-center justify-between">
            <span className="text-xl font-extrabold [font-stretch:115%]">Kryptes</span>
            {onSignOut && <button type="button" onClick={onSignOut} className="text-sm font-medium underline underline-offset-4">Sign out</button>}
          </div>
          <div data-sheet="white" className="border p-6">
            <h1 className="mb-4 text-xl font-bold [font-stretch:108%]">{title}</h1>
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}

const Waiting = () => (
  <div className="kl">
    <div data-sheet="orange" className="grid-paper grid min-h-dvh place-items-center" role="status" aria-label="Loading">
      <Loader2 className="h-8 w-8 animate-spin" />
    </div>
  </div>
);

export const MIN_MASTER = 12;
export function newPasswordProblem(password: string, again: string) {
  if (password.length < MIN_MASTER) return `Use at least ${MIN_MASTER} characters. A few unrelated words work well.`;
  if (new Set(password).size < 6) return "Use more varied characters.";
  const easy = weakness(password);
  if (easy) return `${easy} A few unrelated words work well.`;
  if (password !== again) return "The two passwords do not match.";
  return "";
}

/** Shows a recovery key once, and only continues after the person says it is saved. */
export function RecoverySheet({ recovery, onDone, action }: { recovery: string; onDone: () => Promise<unknown> | void; action: string }) {
  const [kept, setKept] = useState(false);
  const job = useJob();
  const file = `Kryptes recovery key\n\n${recovery}\n\nThis key opens your vault if you forget your master password.\nKeep it offline. Anyone who has it and can sign in to your account can read your vault.\n`;
  return (
    <div className="grid gap-4 text-sm leading-relaxed">
      <p>If you forget your master password, this key is the only way back in. We do not have a copy and cannot reset it.</p>
      <p className="mono select-all break-words border border-dashed line-strong bg-accent p-4 text-center text-[15px] leading-7">{recovery}</p>
      <div className="flex gap-2">
        <Button tone="line" className="flex-1" onClick={() => save(file, "kryptes-recovery-key.txt")}>Download</Button>
        <Button tone="line" className="flex-1" onClick={() => void copySecret(recovery, "Recovery key")}>Copy</Button>
      </div>
      <label className="flex items-start gap-2.5">
        <input type="checkbox" checked={kept} onChange={(e) => setKept(e.target.checked)} className="mt-0.5 h-[18px] w-[18px] accent-[hsl(var(--tint))]" />
        I have saved my recovery key somewhere safe.
      </label>
      <Problem>{job.error}</Problem>
      <Button disabled={!kept} busy={job.busy} onClick={() => void job.run(async () => onDone())}>{action}</Button>
    </div>
  );
}

function Setup() {
  const vault = useVault();
  const job = useJob();
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [forgot, setForgot] = useState(false);
  const [made, setMade] = useState<{ recovery: string; enter: () => Promise<void> } | null>(null);
  const returning = vault.hasOldPasswordItems && !forgot;

  if (made) return <RecoverySheet recovery={made.recovery} onDone={made.enter} action="Open my vault" />;

  const submit = () =>
    void job.run(async () => {
      const problem = returning ? "" : newPasswordProblem(password, again);
      if (problem) throw new Error(problem);
      setMade(await vault.setup(password, forgot));
    });

  return (
    <Form submit={returning ? "Continue" : "Create my vault"} busy={job.busy} error={job.error} onSubmit={submit}>
      <p className="text-sm leading-relaxed text-muted-foreground">
        {returning
          ? "You already have passwords saved in Kryptes. Type the master password you used for them, and we will move them into your updated vault."
          : "Your master password encrypts everything on this device before it is saved. It is separate from the password you sign in with, and we never see it."}
      </p>
      <SecretField label="Master password" mono={false} autoFocus required autoComplete={returning ? "current-password" : "new-password"} value={password} onChange={(e) => setPassword(e.target.value)} hint={returning ? undefined : `At least ${MIN_MASTER} characters. A few unrelated words work well.`} />
      {!returning && <SecretField label="Type it again" mono={false} required autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />}
      {vault.hasOldPasswordItems && (
        <label className="flex items-start gap-2.5 text-sm">
          <input type="checkbox" checked={forgot} onChange={(e) => setForgot(e.target.checked)} className="mt-0.5 h-[18px] w-[18px] accent-[hsl(var(--tint))]" />
          I don't remember it. Start with a new master password. Your older passwords stay locked until you type the old one in Settings.
        </label>
      )}
    </Form>
  );
}

function Unlock() {
  const vault = useVault();
  const job = useJob();
  const [password, setPassword] = useState("");
  const [recovering, setRecovering] = useState(false);
  const [recovery, setRecovery] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const passkey = savedPasskey(vault.userId);

  if (recovering)
    return (
      <Form
        submit="Reset and unlock" busy={job.busy} error={job.error} onCancel={() => (setRecovering(false), job.setError(""))}
        onSubmit={() =>
          void job.run(async () => {
            const problem = newPasswordProblem(next, again);
            if (problem) throw new Error(problem);
            await vault.unlockWithRecovery(recovery, next);
          })
        }
      >
        <Field label="Recovery key" className="[&_input]:mono" required autoFocus value={recovery} onChange={(e) => setRecovery(e.target.value)} hint="Eight groups of four letters and numbers." />
        <SecretField label="New master password" mono={false} required autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
        <SecretField label="Type it again" mono={false} required autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
      </Form>
    );

  return (
    <div className="grid gap-4">
      <Form submit="Unlock" busy={job.busy} error={job.error} onSubmit={() => void job.run(() => vault.unlock(password))}>
        <SecretField label="Master password" mono={false} autoFocus required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </Form>
      {passkey && (
        <Button tone="line" busy={job.busy} onClick={() => void job.run(vault.unlockWithPasskey)}>
          <Fingerprint className="h-4 w-4" /> Unlock with this device
        </Button>
      )}
      <button type="button" onClick={() => (setRecovering(true), job.setError(""))} className="justify-self-start text-sm text-muted-foreground underline underline-offset-4">
        I forgot my master password
      </button>
    </div>
  );
}

/** Accounts with an authenticator app must give a code before the database will return anything. */
function SecondStep({ onDone }: { onDone: () => void }) {
  const job = useJob();
  const [code, setCode] = useState("");
  return (
    <Form
      submit="Continue" busy={job.busy} error={job.error}
      onSubmit={() =>
        void job.run(async () => {
          const { data, error } = await supabase.auth.mfa.listFactors();
          if (error) throw error;
          const factor = data.totp[0];
          if (!factor) throw new Error("No authenticator is set up on this account.");
          const res = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
          if (res.error) throw new Error("That code is not right. Wait for the next one and try again.");
          onDone();
        })
      }
    >
      <Field label="Code from your authenticator app" autoFocus required inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
    </Form>
  );
}

/** Asks for the account's second step before anything that reads the database is mounted. */
export function SecondStepGate({ children, onSignOut }: { children: ReactNode; onSignOut: () => void }) {
  const [step, setStep] = useState<"checking" | "code" | "passed" | "failed">("checking");
  const check = useCallback(async () => {
    setStep("checking");
    const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    setStep(error ? "failed" : data.nextLevel === "aal2" && data.currentLevel !== "aal2" ? "code" : "passed");
  }, []);
  useEffect(() => void check(), [check]);

  if (step === "passed") return <>{children}</>;
  if (step === "checking") return <Waiting />;
  return (
    <Frame title={step === "code" ? "Confirm it's you" : "Could not check your account"} onSignOut={onSignOut}>
      {step === "code" ? <SecondStep onDone={() => setStep("passed")} /> : <Button onClick={() => void check()}>Try again</Button>}
    </Frame>
  );
}

export function Gate({ children, onSignOut }: { children: ReactNode; onSignOut: () => void }) {
  const vault = useVault();
  if (vault.status === "open") return <>{children}</>;
  if (vault.status === "loading") return <Waiting />;
  if (vault.status === "error")
    return (
      <Frame title="Your vault could not be reached" onSignOut={onSignOut}>
        <div className="grid gap-4">
          <Problem>{vault.error}</Problem>
          <Button onClick={() => void vault.check()}>Try again</Button>
        </div>
      </Frame>
    );
  return (
    <Frame title={vault.status === "setup" ? "Set your master password" : "Unlock your vault"} onSignOut={onSignOut}>
      {vault.status === "setup" ? <Setup /> : <Unlock />}
    </Frame>
  );
}
