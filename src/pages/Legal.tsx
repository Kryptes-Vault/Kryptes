/** The privacy policy and the terms. */
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource-variable/martian-mono/wdth.css";
import "@/features/landing/landing.css";

function Page({ title, sections, contact }: { title: string; sections: [string, ReactNode][]; contact: string }) {
  return (
    <div className="kl">
      <header data-sheet="orange" className="grid-paper border-b px-5 py-12">
        <div className="mx-auto max-w-3xl">
          <Link to="/" className="text-lg font-extrabold [font-stretch:115%]">Kryptes</Link>
          <h1 className="display mt-8 text-[clamp(2.2rem,6vw,3.75rem)]">{title}</h1>
          <p className="mt-4 text-sm">Effective December 24, 2026</p>
        </div>
      </header>
      <main data-sheet="white" className="px-5 py-12">
        <div className="mx-auto grid max-w-3xl gap-9">
          {sections.map(([heading, body], i) => (
            <section key={heading}>
              <h2 className="text-xl font-bold [font-stretch:108%]">{i + 1}. {heading}</h2>
              <div className="mt-2 grid gap-3 leading-relaxed text-muted-foreground">{body}</div>
            </section>
          ))}
          <p className="border-t pt-6 text-sm text-muted-foreground">Contact: <a href={`mailto:${contact}`} className="underline underline-offset-4">{contact}</a></p>
        </div>
      </main>
    </div>
  );
}

export const Privacy = () => (
  <Page
    title="Privacy Policy"
    contact="privacy@kryptes.com"
    sections={[
      ["What we cannot see", <p key="a">Passwords, notes, cards, bank accounts, 2FA codes, statements, family file entries and documents are encrypted on your device with AES-256-GCM before they are saved. This includes their names and web addresses. The key is protected by your master password through PBKDF2 and by your recovery key. We never receive either, so we cannot read or recover your vault. Cards and bank accounts saved in versions before December 2026 were encrypted by our server. They are moved into your vault, and out of our reach, the next time you unlock it.</p>],
      ["What we do store", <p key="a">Your email address, and the name and picture your sign-in provider shares. The encrypted vault. An activity log with the time, the kind of item and what was done, never its name or contents. For files, their encrypted contents and size.</p>],
      ["Signing in", <p key="a">Google, Microsoft, X and LinkedIn sign-in is used only to identify you. We do not read your emails, posts or contacts.</p>],
      ["Bank statements", <p key="a">Statements are read and sorted on your device. Only the encrypted result is saved. The original file is not uploaded.</p>],
      ["Password leak check", <p key="a">Weak and reused passwords are found on your device. The leak check runs only when you press its button. For each password, your device sends the first 5 of the 40 characters of its SHA-1 hash straight to Have I Been Pwned, a service run by others. It answers with all leaked hashes that begin that way, and your device compares them. The service never receives a password, a name or your email address. Like any website, it can see your internet address. The result is saved encrypted in your vault.</p>],
      ["One-time links", <p key="a">A shared secret is encrypted on your device. Its key is only in the link itself and is never sent to us. The secret is deleted when it is opened. A link nobody opens stops working when it expires.</p>],
      ["Emergency access", <p key="a">If you print an emergency sheet, its key is made on your device and is never sent to us. We store a copy of your vault key that only the sheet can unlock, what you allowed it to open, and when it was used or practised with. When someone practises, we email you and show them made-up examples only. When someone uses the sheet, we email you and wait the number of days you chose. Unless you stop it, we then give them the encrypted items you allowed.</p>],
      ["Who stores the data", <p key="a">Accounts and the encrypted vault are stored with Supabase, encrypted files with Cloudflare R2. The website runs on Vercel and the server on Render. Sign-in and emergency emails are sent through an email provider.</p>],
      ["No selling, no ads, no AI training", <p key="a">We do not sell your data, use it for advertising, or use it to train AI models.</p>],
      ["Deleting your data", <p key="a">Settings, Account has buttons to empty your vault or close your account. Both delete your items and files. Settings, Your data lets you download an encrypted backup first.</p>],
      ["Jurisdiction", <p key="a">Legal matters are governed by the laws of Hyderabad, India.</p>],
    ]}
  />
);

export const Terms = () => (
  <Page
    title="Terms of Service"
    contact="support@kryptes.com"
    sections={[
      ["Acceptance", <p key="a">By using Kryptes, you agree to these terms. If you do not agree, do not use the app.</p>],
      ["Your master password and recovery key", <p key="a">You are the only holder of the keys to your vault. If you lose both your master password and your recovery key, your data cannot be recovered by anyone, including us.</p>],
      ["Emergency access", <p key="a">Whoever holds your emergency sheet can ask to open your vault. You are responsible for whom you give it to, for keeping your email address working, and for stopping a request you do not want. Opening a vault this way does not transfer ownership of anything in it.</p>],
      ["Your account", <p key="a">You sign in with an email and password or through Google, Microsoft, X or LinkedIn. We use this only to identify you. Keep your sign-in details to yourself.</p>],
      ["Finance", <p key="a">Statements are read on your device and can be read incorrectly. Check the totals against your bank. Nothing in Kryptes is financial advice.</p>],
      ["Cover watch", <p key="a">Cover watch looks for premiums in the statements you add, on your device. It can miss a payment or mistake one for another, and it cannot see payments made elsewhere. It does not show that a policy is active. Only the insurance company can confirm that.</p>],
      ["Storage", <p key="a">Your encrypted data is stored on infrastructure we use, and stays encrypted with keys only you hold. Keep your own backup of anything you cannot afford to lose.</p>],
      ["Limitation of liability", <p key="a">To the maximum extent permitted by law, Kryptes is not liable for data loss caused by forgotten passwords, unauthorized access to your devices, or user error.</p>],
      ["Jurisdiction", <p key="a">These terms are governed by the laws of Hyderabad, India, and legal matters are handled in the courts of Hyderabad.</p>],
    ]}
  />
);
