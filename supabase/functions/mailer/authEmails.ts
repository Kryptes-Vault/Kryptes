/** Every email Kryptes sends. The same file is used by the edge function in supabase/functions/mailer. */

export type EmailData = {
  email_action_type: string;
  token: string;
  token_hash: string;
  token_new?: string;
  token_hash_new?: string;
  redirect_to?: string;
  old_email?: string;
  provider?: string;
};
export type HookPayload = { user: { email?: string; new_email?: string }; email_data: EmailData };
export type Message = { to: string; subject: string; html: string; text: string };
export type Sheet = {
  /** The small label in the orange band, such as "Sign up" */
  tag: string;
  title: string;
  lines: string[];
  code?: string;
  link?: [text: string, url: string];
  facts?: [name: string, value: string][];
  /** The last line. By default it says what to do if the reader did not ask for the email. */
  end?: string;
};

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const NOT_YOU = "If you did not ask for this, ignore this email. Nothing changes until the code is used.";
const NEVER = "Kryptes never asks for your master password or recovery key.";
const SITE = "https://kryptes.vercel.app";
const SANS = "font-family:Archivo,Arial,Helvetica,sans-serif";
const MONO = "font-family:'Martian Mono',Menlo,Consolas,'Courier New',monospace";

/** One drawing sheet: orange title band, white body, ruled title block. Tables and inline styles, because mail apps need them. */
export function sheet(to: string, subject: string, s: Sheet): Message {
  const end = s.end ?? NOT_YOU;
  const cell = "border:1px solid #ead0bf;padding:10px 12px";
  return {
    to,
    subject,
    text: [s.title, ...s.lines, ...(s.code ? [`Code: ${s.code}`] : []), ...(s.facts ?? []).map(([k, v]) => `${k}: ${v}`), ...(s.link ? [`${s.link[0]}: ${s.link[1]}`] : []), end, NEVER].filter(Boolean).join("\n\n"),
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"><title>${escape(subject)}</title></head>
<body style="margin:0;padding:0;background:#fff4eb">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fff4eb"><tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #c84a04">
<tr><td bgcolor="#c84a04" style="background:#c84a04;padding:16px 28px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td width="60"><img src="${SITE}/kryptes.png" width="48" height="48" alt="" style="display:block;width:48px;height:48px;border:0"></td>
<td style="${SANS};font-size:22px;font-weight:bold;color:#ffffff">Kryptes</td>
<td align="right" style="${MONO};font-size:11px;color:#ffffff">${escape(s.tag)}</td></tr></table></td></tr>
<tr><td style="padding:32px 28px 28px">
<h1 style="${SANS};font-size:26px;line-height:1.15;font-weight:bold;color:#22140d;margin:0 0 16px">${escape(s.title)}</h1>
${s.lines.map((l) => `<p style="${SANS};font-size:16px;line-height:1.5;color:#22140d;margin:0 0 16px">${escape(l)}</p>`).join("\n")}
${s.code ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 20px"><tr><td align="center" style="background:#fff4eb;border:1px solid #c84a04;padding:22px 8px;${MONO};font-size:34px;font-weight:bold;letter-spacing:6px;color:#22140d">${escape(s.code)}</td></tr></table>` : ""}
${s.facts?.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:8px 0 20px">${s.facts.map(([k, v]) => `<tr><td width="34%" style="${cell};${SANS};font-size:14px;color:#6b5449">${escape(k)}</td><td style="${cell};${SANS};font-size:14px;color:#22140d;word-break:break-word">${escape(v)}</td></tr>`).join("")}</table>` : ""}
${s.link ? `<p style="margin:8px 0 24px"><a href="${escape(s.link[1])}" style="${SANS};display:inline-block;background:#c84a04;color:#ffffff;font-size:16px;font-weight:bold;padding:13px 22px;text-decoration:none">${escape(s.link[0])}</a></p>` : ""}
${end ? `<p style="${SANS};font-size:14px;line-height:1.5;color:#6b5449;margin:0">${escape(end)}</p>` : ""}</td></tr>
<tr><td style="border-top:1px solid #ead0bf;padding:14px 28px;${SANS};font-size:13px;line-height:1.5;color:#6b5449">${NEVER}</td></tr>
</table></td></tr></table></body></html>`,
  };
}

/** Sign-up and password reset show only a code, because that is what the app asks for and mail scanners open links. */
const ASKED: Record<string, [tag: string, subject: string, title: string, line: string, button?: string]> = {
  signup: ["Sign up", "Your Kryptes code", "Confirm your email", "Type this code in Kryptes to finish creating your account."],
  recovery: ["Password", "Choose a new Kryptes password", "Choose a new password", "Type this code in Kryptes to change the password you sign in with. Your master password stays the same."],
  reauthentication: ["Check", "Your Kryptes code", "Confirm it is you", "Type this code in Kryptes to go on."],
  magiclink: ["Sign in", "Sign in to Kryptes", "Sign in to Kryptes", "Use the button or type the code.", "Sign in"],
  invite: ["Invitation", "You are invited to Kryptes", "You are invited to Kryptes", "Accept the invitation to create your account.", "Accept"],
  email_change: ["Email", "Confirm your new email for Kryptes", "Confirm your new email", "Confirm that you want to change the email address on your account.", "Confirm change"],
};

const SAFE = "If this was you, there is nothing to do. If it was not, choose a new password now and check two-step sign-in in Settings.";
/** Sent after something important changed. Supabase sends these only when they are turned on. */
const CHANGED: Record<string, [subject: string, line: (d: EmailData, u: HookPayload["user"]) => string]> = {
  password_changed_notification: ["Your Kryptes password was changed", () => "The password you sign in with was changed. Your master password was not."],
  email_changed_notification: ["Your Kryptes email was changed", (d, u) => `The email address on your account changed from ${d.old_email || "the old one"} to ${u.email || "a new one"}.`],
  phone_changed_notification: ["Your Kryptes phone number was changed", () => "The phone number on your account was changed."],
  mfa_factor_enrolled_notification: ["Two-step sign-in is on", () => "An authenticator app was added. From now on, signing in also needs its code."],
  mfa_factor_unenrolled_notification: ["Two-step sign-in was removed", () => "An authenticator app was removed from your account."],
  identity_linked_notification: ["A new way to sign in was added", (d) => `You can now sign in to your account with ${d.provider || "another service"}.`],
  identity_unlinked_notification: ["A way to sign in was removed", (d) => `Signing in with ${d.provider || "another service"} was removed from your account.`],
};

export function messagesFor({ user, email_data: d }: HookPayload, supabaseUrl: string, site = SITE): Message[] {
  const type = d.email_action_type;
  const changed = CHANGED[type];
  if (changed) {
    const to = (type === "email_changed_notification" && d.old_email) || user.email;
    if (!to) throw new Error("The request has no email address.");
    return [sheet(to, changed[0], { tag: "Security", title: changed[0], lines: [changed[1](d, user)], link: ["Open Kryptes", site], end: SAFE })];
  }
  const copy = ASKED[type];
  if (!copy) throw new Error(`Unknown email type: ${type}`);
  const [tag, subject, title, line, button] = copy;

  const build = (to: string | undefined, code: string, hash: string): Message => {
    if (!to) throw new Error("The request has no email address.");
    const query = new URLSearchParams({ token: hash, type, redirect_to: d.redirect_to ?? "" });
    const link: Sheet["link"] = button && hash ? [button, `${supabaseUrl.replace(/\/$/, "")}/auth/v1/verify?${query}`] : undefined;
    return sheet(to, subject, { tag, title, lines: [line], code, link, end: link ? "If you did not ask for this, ignore this email." : undefined });
  };

  if (type !== "email_change") return [build(user.email, d.token, d.token_hash)];
  // Supabase pairs these crosswise: `token` with `token_hash_new` is for the old address, `token_new` with `token_hash` for the new one.
  if (d.token_hash_new && d.token_new) return [build(user.email, d.token, d.token_hash_new), build(user.new_email, d.token_new, d.token_hash)];
  return [build(user.new_email ?? user.email, d.token || (d.token_new ?? ""), d.token_hash || (d.token_hash_new ?? ""))];
}

/* ---------- to the person who runs Kryptes ---------- */

export const newAccount = (to: string, a: { email: string; how: string; when: string; total: number }) =>
  sheet(to, `New Kryptes account: ${a.email}`, {
    tag: "Owner", title: "Someone created an account", lines: ["A new person has joined Kryptes."],
    facts: [["Email", a.email], ["Signed up with", a.how], ["When", a.when], ["Accounts now", String(a.total)]], end: "",
  });

export const mailBroken = (to: string, a: { reason: string; when: string; refused: boolean }) =>
  sheet(to, "Action needed: Kryptes cannot send email through Gmail", {
    tag: "Owner", title: a.refused ? "Gmail no longer accepts our app password" : "Gmail is not taking our emails",
    lines: a.refused
      ? ["Google has cancelled the app password that Kryptes uses, or it was changed.", "Create a new app password. Then replace GMAIL_APP_PASSWORD in Supabase, under Edge Functions, Secrets.", "Until then, codes for signing up and resetting a password may not reach people."]
      : ["Kryptes could not send through Gmail. If the reason below mentions a limit, it clears by itself within a day.", "This email came through the backup sender."],
    facts: [["First seen", a.when], ["Reason", a.reason]], link: a.refused ? ["Open app passwords", "https://myaccount.google.com/apppasswords"] : undefined, end: "",
  });

export const mailFixed = (to: string, a: { from: string; until: string }) =>
  sheet(to, "Kryptes can send email again", {
    tag: "Owner", title: "Gmail works again", lines: ["There is nothing to do.", "Codes for signing up and resetting a password may not have reached people in between. They can ask for a new one."],
    facts: [["Broken since", a.from], ["Working again", a.until]], end: "",
  });

export const trialWarning = (to: string) =>
  sheet(to, "Test: Kryptes can warn you when Gmail stops working", {
    tag: "Owner", title: "This is only a test", lines: ["Gmail is not broken. You asked for this email to see that warnings reach you.", "A real one says what went wrong and what to do.", "If this landed in spam, mark it as not spam."], end: "",
  });
