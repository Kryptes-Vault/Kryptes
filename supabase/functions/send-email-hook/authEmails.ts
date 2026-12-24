/** The emails Supabase Auth asks for. The same file is used by the edge function in supabase/functions/send-email-hook. */

export type EmailData = {
  email_action_type: string;
  token: string;
  token_hash: string;
  token_new?: string;
  token_hash_new?: string;
  redirect_to?: string;
};
export type HookPayload = { user: { email?: string; new_email?: string }; email_data: EmailData };
export type Message = { to: string; subject: string; html: string; text: string };

const COPY: Record<string, [subject: string, line: string, button: string]> = {
  signup: ["Confirm your email for Kryptes", "Confirm your email address to finish creating your account.", "Confirm email"],
  recovery: ["Choose a new Kryptes password", "You asked to change the password you sign in with. This does not change your master password.", "Choose a new password"],
  magiclink: ["Sign in to Kryptes", "Use this link to sign in.", "Sign in"],
  invite: ["You are invited to Kryptes", "Accept the invitation to create your account.", "Accept"],
  email_change: ["Confirm your new email for Kryptes", "Confirm that you want to change the email address on your account.", "Confirm change"],
  reauthentication: ["Your Kryptes code", "Type this code to confirm it is you.", ""],
};

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function messagesFor({ user, email_data: d }: HookPayload, supabaseUrl: string): Message[] {
  const copy = COPY[d.email_action_type];
  if (!copy) throw new Error(`Unknown email type: ${d.email_action_type}`);
  const [subject, line, button] = copy;

  const build = (to: string | undefined, code: string, hash: string): Message => {
    if (!to) throw new Error("The request has no email address.");
    const query = new URLSearchParams({ token: hash, type: d.email_action_type, redirect_to: d.redirect_to ?? "" });
    const link = button && hash ? `${supabaseUrl.replace(/\/$/, "")}/auth/v1/verify?${query}` : "";
    return {
      to,
      subject,
      text: `${line}\n\n${link ? `${button}: ${link}\n\n` : ""}Code: ${code}\n\nIf you did not ask for this, ignore this email.`,
      html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:32px 24px;color:#22140d">
<p style="font-size:20px;font-weight:bold;color:#c84a04;margin:0 0 24px">Kryptes</p>
<p style="font-size:16px;line-height:1.5;margin:0 0 24px">${escape(line)}</p>
${link ? `<p style="margin:0 0 24px"><a href="${escape(link)}" style="display:inline-block;background:#c84a04;color:#fff;padding:12px 20px;text-decoration:none;font-weight:bold">${button}</a></p>` : ""}
<p style="font-size:14px;margin:0 0 24px">Or type this code: <b style="font-size:18px;letter-spacing:2px">${escape(code)}</b></p>
<p style="font-size:13px;color:#6b5449;margin:0">If you did not ask for this, ignore this email.</p></div>`,
    };
  };

  if (d.email_action_type !== "email_change") return [build(user.email, d.token, d.token_hash)];
  // Supabase pairs these crosswise: `token` with `token_hash_new` is for the old address, `token_new` with `token_hash` for the new one.
  if (d.token_hash_new && d.token_new) return [build(user.email, d.token, d.token_hash_new), build(user.new_email, d.token_new, d.token_hash)];
  return [build(user.new_email ?? user.email, d.token || (d.token_new ?? ""), d.token_hash || (d.token_hash_new ?? ""))];
}
