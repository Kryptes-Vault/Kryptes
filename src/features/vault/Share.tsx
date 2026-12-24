/** One-time links. The secret is encrypted here, and the key is only in the part of the link after #. */
import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { sealForLink } from "./lib/crypto";
import { type Kind, logAction } from "./lib/items";
import { Button, copySecret, Form, Modal, Pick, useJob } from "./ui";
import { useVault } from "./VaultContext";

export type SharedField = { label: string; value: string };
export type Shared = { title: string; fields: SharedField[] };

const HOURS: [string, string][] = [["1", "1 hour"], ["24", "1 day"], ["168", "7 days"]];

export async function createLink(content: Shared[], hours: number) {
  const { packed, fragment } = await sealForLink(JSON.stringify({ v: 2, items: content }));
  const { data, error } = await supabase
    .from("shared_secrets")
    .insert({ ciphertext: packed, burn_after_read: true, expires_at: new Date(Date.now() + hours * 3_600_000).toISOString() })
    .select("id")
    .single();
  if (error) throw new Error(`Could not create the link: ${error.message}`);
  return `${window.location.origin}/share/${data.id}#${fragment}`;
}

export function LinkReady({ url, onClose }: { url: string; onClose: () => void }) {
  return (
    <div className="grid gap-4 text-sm leading-relaxed">
      <p className="mono select-all break-all border line-strong bg-accent p-3 text-xs leading-5">{url}</p>
      <p className="text-muted-foreground">It opens once and is then deleted. Send the whole link, including the part after #.</p>
      <div className="flex justify-end gap-2">
        <Button tone="line" onClick={onClose}>Done</Button>
        <Button onClick={() => void copySecret(url, "Link")}>Copy link</Button>
      </div>
    </div>
  );
}

export function ShareModal({ kind, itemId, title, fields, onClose }: { kind: Kind; itemId: string; title: string; fields: SharedField[]; onClose: () => void }) {
  const { userId } = useVault();
  const job = useJob();
  const filled = fields.filter((f) => f.value);
  const [on, setOn] = useState(() => new Set(filled.map((f) => f.label)));
  const [hours, setHours] = useState("24");
  const [url, setUrl] = useState("");
  return (
    <Modal title={`Share ${title}`} onClose={onClose}>
      {url ? (
        <LinkReady url={url} onClose={onClose} />
      ) : (
        <Form
          submit="Create one-time link" busy={job.busy} error={job.error} onCancel={onClose}
          onSubmit={() =>
            void job.run(async () => {
              const chosen = filled.filter((f) => on.has(f.label));
              if (!chosen.length) throw new Error("Choose at least one thing to share.");
              setUrl(await createLink([{ title, fields: chosen }], Number(hours)));
              void logAction(userId, "share", kind, itemId);
            })
          }
        >
          <fieldset className="grid gap-2">
            <legend className="mb-1.5 text-sm font-medium">What to include</legend>
            {filled.map((f) => (
              <label key={f.label} className="flex items-center gap-2.5 text-sm">
                <input
                  type="checkbox" checked={on.has(f.label)} className="h-[18px] w-[18px] accent-[hsl(var(--tint))]"
                  onChange={() => setOn((s) => new Set(s.has(f.label) ? [...s].filter((x) => x !== f.label) : [...s, f.label]))}
                />
                {f.label}
              </label>
            ))}
          </fieldset>
          <Pick label="Expires if unopened after" options={HOURS} value={hours} onChange={(e) => setHours(e.target.value)} />
        </Form>
      )}
    </Modal>
  );
}
