import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { getOAuthRedirectUrl, getProviderOptions, signInWith } from "@/lib/oauthRedirect";
import { isSupabaseConfigured, supabase, supabaseConfigNotice } from "@/lib/supabase";

function useRun() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (work: () => Promise<void>) => {
    if (!isSupabaseConfigured) return void toast.error(supabaseConfigNotice);
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  };
  const problem = error && (
    <p role="alert" className="border border-current bg-background/50 px-3 py-2 text-sm font-medium">{error}</p>
  );
  return { busy, setError, run, problem };
}

/** Where a new account's email is confirmed, right after signing up or on a later visit. */
export function ConfirmEmail({ email }: { email: string }) {
  const navigate = useNavigate();
  const { busy, run, problem } = useRun();
  const [code, setCode] = useState("");
  const [again, setAgain] = useState(false);

  const verify = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const { data, error } = await supabase.auth.verifyOtp({ email, token: code, type: "signup" });
      if (error) throw new Error("That code is wrong or has expired. Check it, or send a new one.");
      if (!data.session) throw new Error("That code did not sign you in. Try signing in instead.");
      navigate("/dashboard");
    });
  };
  const resend = () =>
    run(async () => {
      const { error } = await supabase.auth.resend({ type: "signup", email, options: { emailRedirectTo: getOAuthRedirectUrl() } });
      if (error) throw error;
      setAgain(true);
    });

  return (
    <form onSubmit={verify} className="flex flex-col gap-4">
      <div>
        <h2 className="text-xl font-bold [font-stretch:108%]">Check your email</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          We sent a code to {email}. If you do not see it, <strong className="font-semibold text-foreground">look in your spam folder</strong>.
        </p>
      </div>
      <label className="grid gap-1.5 text-sm font-medium" htmlFor="kl-code">
        Code
        <input id="kl-code" className="field mono" inputMode="numeric" autoComplete="one-time-code" required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
      </label>
      {problem}
      <button className="btn" disabled={busy || code.length < 6}>{busy ? "Checking…" : "Open my vault"}</button>
      <button type="button" className="btn btn-line" disabled={busy || again} onClick={resend}>{again ? "New code sent" : "Send a new code"}</button>
    </form>
  );
}

/** The working sign-up form, on the cover sheet and on the /auth page. */
export function SignUp() {
  const navigate = useNavigate();
  const { busy, setError, run, problem } = useRun();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [agree, setAgree] = useState(false);
  const [show, setShow] = useState(false);
  const [sent, setSent] = useState(false);

  const google = () =>
    run(async () => {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: getOAuthRedirectUrl(), ...getProviderOptions("google") },
      });
      if (error) throw error;
    });

  const create = (e: FormEvent) => {
    e.preventDefault();
    if (!agree) return setError("Tick the box to agree to the Terms and Privacy Policy.");
    void run(async () => {
      const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: getOAuthRedirectUrl() } });
      if (error) throw error;
      if (data.session) return navigate("/dashboard");
      // Supabase answers an email that is already registered with an empty list of identities
      if (data.user && !data.user.identities?.length) throw new Error("There is already an account with this email. Sign in instead.");
      setSent(true);
    });
  };

  if (sent) return <ConfirmEmail email={email} />;

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-xl font-bold [font-stretch:108%]">Create your account</h2>
        <p className="mt-1 text-sm text-muted-foreground">Start with one password or one document.</p>
      </div>
      {signInWith("google") && (
        <>
          <button type="button" className="btn btn-line" disabled={busy} onClick={google}>
            <span aria-hidden className="grid h-5 w-5 place-items-center rounded-full bg-[hsl(var(--tint))] text-[13px] font-bold text-white">G</span>
            Continue with Google
          </button>
          <div className="flex items-center gap-3">
            <span className="h-px flex-1 bg-border" />
            <span className="caps text-muted-foreground">or email</span>
            <span className="h-px flex-1 bg-border" />
          </div>
        </>
      )}
      <form onSubmit={create} className="flex flex-col gap-3.5">
        <label className="grid gap-1.5 text-sm font-medium" htmlFor="kl-email">
          Email
          <input id="kl-email" type="email" autoComplete="email" required className="field" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <div className="grid gap-1.5 text-sm font-medium">
          <label htmlFor="kl-password">Password</label>
          <div className="relative">
            <input id="kl-password" type={show ? "text" : "password"} autoComplete="new-password" required minLength={8} className="field !pr-12" value={password} onChange={(e) => setPassword(e.target.value)} />
            <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? "Hide password" : "Show password"} className="absolute right-0 top-0 grid h-11 w-11 place-items-center">
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>
        <label className="flex items-start gap-2.5 text-[13px] leading-snug text-muted-foreground">
          <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-px h-[18px] w-[18px] shrink-0 accent-[hsl(var(--tint))]" />
          <span>
            I agree to the <Link to="/terms" className="underline underline-offset-4">Terms</Link> and{" "}
            <Link to="/privacy" className="underline underline-offset-4">Privacy Policy</Link>.
          </span>
        </label>
        {problem}
        <button className="btn" disabled={busy}>{busy ? "Working…" : "Create account"}</button>
      </form>
      <p className="text-[13px] text-muted-foreground">
        Already have an account? <Link to="/auth" className="font-semibold underline underline-offset-4">Sign in</Link>
      </p>
    </div>
  );
}
