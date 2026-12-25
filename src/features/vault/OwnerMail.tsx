/** Whether Kryptes can send email. Only the person who runs Kryptes gets an answer from the database, so only they see any of this. */
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Button, Problem, useJob } from "./ui";

export type MailState = {
  checked: string | null; since: string | null; reason: string | null; refused: boolean;
  backup: boolean; backupAt: string | null; backupError: string | null;
};
const HOUR = 3_600_000;
const PASSWORDS = "https://myaccount.google.com/apppasswords";
const PROJECT = /^https:\/\/([a-z0-9]+)\.supabase\.co/.exec(import.meta.env.VITE_SUPABASE_URL ?? "")?.[1];
const SECRETS = PROJECT ? `https://supabase.com/dashboard/project/${PROJECT}/functions/secrets` : "https://supabase.com/dashboard";

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
/** Checks run every six hours. After two missed ones, something other than Gmail has stopped. */
export const mailTrouble = (m: MailState, now = Date.now()) => (m.since ? "broken" : !m.checked || now - Date.parse(m.checked) > 13 * HOUR ? "silent" : null);

const ask = async () => (await supabase.rpc("owner_mail")).data as MailState | null;

function useOwnerMail() {
  const [mail, setMail] = useState<MailState | null>(null);
  const alive = useRef(true);
  const job = useJob();
  useEffect(() => {
    alive.current = true;
    const look = () => document.visibilityState === "visible" && void ask().then((m) => alive.current && setMail(m), () => {});
    look();
    document.addEventListener("visibilitychange", look);
    window.addEventListener("kl-mail", look);
    return () => {
      alive.current = false;
      document.removeEventListener("visibilitychange", look);
      window.removeEventListener("kl-mail", look);
    };
  }, []);

  /** Starts a check or a test, then waits for the mailer to write down how it went. */
  const run = (what: "check" | "test", done: string) =>
    job.run(async () => {
      const before = await ask();
      const { data: started, error } = await supabase.rpc("owner_mail_try", { what });
      if (error) throw new Error("Could not start. Try again in a moment.");
      if (!started) throw new Error("One was started just now. Wait 20 seconds, then try again.");
      for (let i = 0; i < 25; i++) {
        await new Promise((r) => setTimeout(r, 1200));
        const m = await ask();
        const finished = m && (what === "check" ? m.checked !== before?.checked : m.backupAt !== before?.backupAt || m.backupError !== before?.backupError);
        if (!finished) continue;
        window.dispatchEvent(new Event("kl-mail"));
        if (what === "check" && m.since) throw new Error("Gmail still does not take our emails.");
        if (what === "test" && m.backupError) throw new Error(`The test could not be sent. ${m.backupError}`);
        return;
      }
      throw new Error("No answer yet. Look again in a minute.");
    }, done);
  return { mail, run, busy: job.busy, error: job.error };
}

const Away = ({ to, children }: { to: string; children: string }) => <a href={to} target="_blank" rel="noreferrer" className="font-semibold underline underline-offset-2">{children}</a>;

export function MailBanner() {
  const { mail, run, busy, error } = useOwnerMail();
  const trouble = mail && mailTrouble(mail);
  if (!trouble) return null;
  return (
    <section role="alert" className="mb-6 flex flex-wrap items-start justify-between gap-3 border border-red-700 bg-red-50 px-4 py-3 text-red-900">
      <div className="min-w-0 max-w-[66ch] text-sm leading-relaxed">
        {trouble === "broken" ? (
          <>
            <h2 className="font-bold">Kryptes cannot send email through Gmail</h2>
            <p>Broken since {when(mail.since!)}. New people may not get their sign-up code. Only you see this message.</p>
            {mail.refused ? (
              <ol className="mt-2 grid list-decimal gap-1 pl-5">
                <li>Create a new <Away to={PASSWORDS}>app password</Away> in the Gmail account that sends for Kryptes.</li>
                <li>In <Away to={SECRETS}>Supabase secrets</Away>, save it as GMAIL_APP_PASSWORD.</li>
                <li>Come back and press Check again.</li>
              </ol>
            ) : (
              <p className="mt-1 break-words">Gmail said: {mail.reason}. A sending limit clears by itself within a day.</p>
            )}
          </>
        ) : (
          <>
            <h2 className="font-bold">Kryptes has stopped checking its emails</h2>
            <p>{mail.checked ? `The last check was on ${when(mail.checked)}.` : "No check has finished yet."} Press Check again. If this message stays, open <Away to={SECRETS.replace(/\/secrets$/, "")}>Supabase functions</Away> and see if the mailer is running. Only you see this message.</p>
          </>
        )}
        <Problem>{error}</Problem>
      </div>
      <Button tone="danger" busy={busy} onClick={() => void run("check", "Gmail works again.")}>Check again</Button>
    </section>
  );
}

/** The same facts at any time, in Settings. */
export function MailRow() {
  const { mail, run, busy, error } = useOwnerMail();
  if (!mail) return null;
  const trouble = mailTrouble(mail);
  return (
    <section className="mt-6 border" aria-labelledby="kl-mail">
      <h2 id="kl-mail" className="caps border-b px-5 py-3 text-muted-foreground">Kryptes emails, shown only to you</h2>
      <div className="flex flex-wrap items-center justify-between gap-4 border-b px-5 py-4">
        <div className="min-w-0 max-w-[56ch] text-sm leading-relaxed">
          <h3 className="font-bold">{trouble === "broken" ? "Gmail is not working" : trouble ? "Not checked lately" : "Gmail works"}</h3>
          <p className="text-muted-foreground">{mail.checked ? `Last checked on ${when(mail.checked)}.` : "Not checked yet."} Kryptes checks every six hours.</p>
        </div>
        <Button tone="line" busy={busy} onClick={() => void run("check", "Gmail works.")}>Check now</Button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
        <div className="min-w-0 max-w-[56ch] text-sm leading-relaxed">
          <h3 className="font-bold">{!mail.backup ? "Warnings by email are off" : mail.backupError ? "Warnings by email do not get out" : "Warnings by email are on"}</h3>
          <p className="break-words text-muted-foreground">
            {!mail.backup ? <>Without them, you see a problem only when you open your vault. Make a free key at <Away to="https://resend.com/api-keys">Resend</Away> with the email address that gets the owner emails, then save it in <Away to={SECRETS}>Supabase secrets</Away> as RESEND_API_KEY. Press Check now when you are done.</>
              : mail.backupError ? `The last one failed: ${mail.backupError}`
              : mail.backupAt ? `The last one was sent on ${when(mail.backupAt)}.` : "Send a test to see that they reach you."}
          </p>
        </div>
        {mail.backup && <Button tone="line" busy={busy} onClick={() => void run("test", "Test sent. Look in your inbox, and in spam.")}>Send a test</Button>}
      </div>
      {error && <div className="border-t px-5 py-3"><Problem>{error}</Problem></div>}
    </section>
  );
}
