/** Where a one-time link opens. The key is in the part after #, which browsers never send to a server. */
import { useState } from "react";
import { useParams } from "react-router-dom";
import { Sheet } from "@/features/auth/AuthPage";
import type { Shared } from "@/features/vault/Share";
import { linkKey, openFromLink } from "@/features/vault/lib/crypto";
import { Button, Line, Problem, useJob } from "@/features/vault/ui";
import { supabase } from "@/lib/supabase";

function read(text: string): Shared[] {
  try {
    const j = JSON.parse(text);
    if (j.v === 2 && Array.isArray(j.items)) return j.items;
    // Links made before this version
    if (j.title != null || j.body != null) return [{ title: j.title || "Shared with you", fields: [{ label: "Secret", value: j.body ?? "" }] }];
  } catch {
    // Plain text is fine too
  }
  return [{ title: "Shared with you", fields: [{ label: "Secret", value: text }] }];
}

export default function ShareReceive() {
  const { secretId = "" } = useParams();
  const [fragment] = useState(() => window.location.hash.slice(1));
  const [items, setItems] = useState<Shared[] | null>(null);
  const job = useJob();

  const open = () =>
    void job.run(async () => {
      const incomplete = "This link is incomplete. Ask for the full link, including the part after #.";
      if (!fragment || !/^[0-9a-f-]{36}$/i.test(secretId)) throw new Error(incomplete);
      // Checked first: a broken key must not use up the only read
      const key = await linkKey(fragment).catch(() => null);
      if (!key) throw new Error(incomplete);
      const { data, error } = await supabase.rpc("get_and_burn_secret", { secret_id: secretId });
      if (error) throw new Error("Could not reach Kryptes. The secret was not opened, so try again.");
      if (data == null) throw new Error("There is nothing here any more. The link was already opened, was cancelled, or has expired.");
      const text = await openFromLink(data as string, key).catch(() => null);
      if (text === null) throw new Error("This link has the wrong key, so the secret could not be read. It is now deleted. Ask for a new link.");
      setItems(read(text));
      window.history.replaceState(null, "", window.location.pathname);
    });

  return (
    <Sheet>
      <h1 className="text-xl font-bold [font-stretch:108%]">{items ? "Shared with you" : "Someone sent you a secret"}</h1>
      {items ? (
        <div className="mt-3 grid gap-4">
          <p className="text-sm leading-relaxed text-muted-foreground">The stored copy is deleted. Save what you need before you close this page.</p>
          {items.map((item, i) => (
            <section key={i} className="border p-4">
              <h2 className="mb-1 font-bold">{item.title}</h2>
              {item.fields.map((f) =>
                f.value.includes("\n") ? <pre key={f.label} className="mono whitespace-pre-wrap break-words text-xs leading-5">{f.value}</pre>
                  : <Line key={f.label} label={f.label} value={f.value} secret={/password|cvv|number|secret|note/i.test(f.label)} />,
              )}
            </section>
          ))}
        </div>
      ) : (
        <div className="mt-3 grid gap-4">
          <p className="text-sm leading-relaxed text-muted-foreground">You can open it once. After that it is deleted for good, so open it when you are ready to read or save it.</p>
          <Problem>{job.error}</Problem>
          <Button busy={job.busy} onClick={open}>Open it now</Button>
        </div>
      )}
    </Sheet>
  );
}
