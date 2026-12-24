/** Signing in, creating an account, and choosing a new password by email. */
import { type ReactNode, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource-variable/martian-mono/wdth.css";
import "@/features/landing/landing.css";
import { SignUp } from "@/features/landing/SignUp";
import { SecondStepGate } from "@/features/vault/Gate";
import { Button, Field, Form, Problem, SecretField, useJob } from "@/features/vault/ui";
import { getOAuthRedirectUrl, getProviderOptions } from "@/lib/oauthRedirect";
import { isSupabaseConfigured, supabase, supabaseConfigNotice } from "@/lib/supabase";

export function Sheet({ children }: { children: ReactNode }) {
  return (
    <div className="kl">
      <main data-sheet="orange" className="grid-paper grid min-h-dvh place-items-center px-4 py-10">
        <div className="w-full max-w-md">
          <Link to="/" className="mb-4 inline-block text-xl font-extrabold [font-stretch:115%]">Kryptes</Link>
          <div data-sheet="white" className="border p-6">{children}</div>
        </div>
      </main>
    </div>
  );
}

const PROVIDERS = [["google", "Google"], ["azure", "Microsoft"], ["x", "X"], ["linkedin_oidc", "LinkedIn"]] as const;

type EmailProps = { email: string; setEmail: (email: string) => void };

function SignIn({ email, setEmail }: EmailProps) {
  const job = useJob();
  const [password, setPassword] = useState("");
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [resent, setResent] = useState(false);

  const provider = (id: (typeof PROVIDERS)[number][0]) =>
    void job.run(async () => {
      const { error } = await supabase.auth.signInWithOAuth({ provider: id, options: { redirectTo: getOAuthRedirectUrl(), ...getProviderOptions(id) } });
      if (error) throw error;
    });

  return (
    <div className="grid gap-4">
      <h1 className="text-xl font-bold [font-stretch:108%]">Sign in</h1>
      <div className="grid grid-cols-2 gap-2">
        {PROVIDERS.map(([id, name]) => <Button key={id} tone="line" className="!min-h-11" disabled={job.busy} onClick={() => provider(id)}>{name}</Button>)}
      </div>
      <div className="flex items-center gap-3">
        <span className="h-px flex-1 bg-border" /><span className="caps text-muted-foreground">or email</span><span className="h-px flex-1 bg-border" />
      </div>
      <Form
        submit="Sign in" busy={job.busy} error={job.error}
        onSubmit={() =>
          void job.run(async () => {
            const { error } = await supabase.auth.signInWithPassword({ email, password });
            setUnconfirmed(error?.code === "email_not_confirmed");
            if (error?.code === "invalid_credentials") throw new Error("That email and password do not match an account.");
            if (error?.code === "email_not_confirmed") throw new Error("Confirm your email first. Open the link we sent you.");
            if (error) throw error;
          })
        }
      >
        <Field label="Email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <SecretField label="Password" mono={false} autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </Form>
      {unconfirmed && (
        <Button
          tone="line" disabled={resent}
          onClick={() =>
            void job.run(async () => {
              const { error } = await supabase.auth.resend({ type: "signup", email, options: { emailRedirectTo: getOAuthRedirectUrl() } });
              if (error) throw error;
              setResent(true);
            })
          }
        >
          {resent ? "Sent. Check your email." : "Send the email again"}
        </Button>
      )}
      <p className="flex flex-wrap justify-between gap-2 text-sm">
        <Link to="/auth?mode=forgot" className="underline underline-offset-4">Forgot password?</Link>
        <Link to="/auth?mode=signup" className="font-semibold underline underline-offset-4">Create an account</Link>
      </p>
    </div>
  );
}

function Forgot({ email, setEmail }: EmailProps) {
  const job = useJob();
  const navigate = useNavigate();
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-xl font-bold [font-stretch:108%]">{sent ? "Check your email" : "Choose a new sign-in password"}</h1>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
          {sent ? `If ${email} has an account, a message is on its way. Open its link in this browser, or type its code here.` : "This changes the password for your account. It does not change or reset your master password."}
        </p>
      </div>
      {sent ? (
        <Form
          submit="Continue" busy={job.busy} error={job.error} onCancel={() => setSent(false)}
          onSubmit={() =>
            void job.run(async () => {
              const { error } = await supabase.auth.verifyOtp({ email, token: code, type: "recovery" });
              if (error) throw new Error("That code is wrong or has expired.");
              navigate("/auth/reset", { replace: true });
            })
          }
        >
          <Field label="Code" inputMode="numeric" autoComplete="one-time-code" required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
        </Form>
      ) : (
        <Form
          submit="Send email" busy={job.busy} error={job.error}
          onSubmit={() =>
            void job.run(async () => {
              const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/auth/reset` });
              if (error) throw error;
              setSent(true);
            })
          }
        >
          <Field label="Email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Form>
      )}
      <Link to="/auth" className="text-sm underline underline-offset-4">Back to sign in</Link>
    </div>
  );
}

export default function AuthPage() {
  const { user, isLoading } = useAuth();
  const [params] = useSearchParams();
  const mode = params.get("mode");
  // Kept here so an address typed on one form is still there on the other
  const [email, setEmail] = useState("");
  const from = (useLocation().state as { from?: { pathname: string } } | null)?.from?.pathname;
  // Checking a recovery code signs the person in, and Forgot then sends them to the reset page itself
  if (user && mode !== "forgot") return <Navigate to={from ?? "/dashboard"} replace />;
  if (isLoading) return <Sheet><p role="status" className="text-sm">Checking your session…</p></Sheet>;
  return (
    <Sheet>
      {!isSupabaseConfigured && <div className="mb-4"><Problem>{supabaseConfigNotice}</Problem></div>}
      {mode === "forgot" ? <Forgot {...{ email, setEmail }} /> : mode === "signup" ? <SignUp /> : <SignIn {...{ email, setEmail }} />}
    </Sheet>
  );
}

export function ResetPassword() {
  const { user, isLoading } = useAuth();
  const navigate = useNavigate();
  const job = useJob();
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  if (isLoading) return <Sheet><p role="status" className="text-sm">Checking your link…</p></Sheet>;
  if (!user)
    return (
      <Sheet>
        <h1 className="text-xl font-bold">This link does not work</h1>
        <p className="my-3 text-sm leading-relaxed text-muted-foreground">It has expired, was already used, or was opened in a different browser from the one that asked for it. Ask for a new one, or type the code from the email instead.</p>
        <Link to="/auth?mode=forgot" className="btn btn-sm">Try again</Link>
      </Sheet>
    );
  return (
    <SecondStepGate onSignOut={() => void supabase.auth.signOut({ scope: "local" })}>
      <Sheet>
        <h1 className="mb-4 text-xl font-bold [font-stretch:108%]">Choose a new sign-in password</h1>
        <Form
          submit="Save password" busy={job.busy} error={job.error}
          onSubmit={() =>
            void job.run(async () => {
              if (password !== again) throw new Error("The two passwords do not match.");
              const { error } = await supabase.auth.updateUser({ password });
              if (error) throw error;
              navigate("/dashboard", { replace: true });
            })
          }
        >
          <SecretField label="New password" mono={false} autoFocus required minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <SecretField label="Type it again" mono={false} required autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
        </Form>
      </Sheet>
    </SecondStepGate>
  );
}

/** Where providers and email links return to. The Supabase client swaps the code in the address for a session by itself. */
export function AuthCallback() {
  const { user, isLoading } = useAuth();
  const [reason] = useState(() => {
    const read = (s: string) => new URLSearchParams(s.replace(/^[?#]/, "")).get("error_description");
    return read(window.location.search) ?? read(window.location.hash);
  });
  if (user) return <Navigate to="/dashboard" replace />;
  if (isLoading) return <Sheet><p role="status" className="text-sm">Signing you in…</p></Sheet>;
  return (
    <Sheet>
      <h1 className="text-xl font-bold">You are not signed in yet</h1>
      <p className="my-3 text-sm leading-relaxed text-muted-foreground">{reason ?? "The link was opened in a different browser from the one you started in, or it was already used. If you were confirming your email, it is confirmed now, so just sign in."}</p>
      <Link to="/auth" className="btn btn-sm">Go to sign in</Link>
    </Sheet>
  );
}
