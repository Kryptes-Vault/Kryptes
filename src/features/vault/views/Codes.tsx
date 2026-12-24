import { useEffect, useState } from "react";
import { Camera, ImageUp, Pencil, Plus, Trash2 } from "lucide-react";
import { type Item } from "../lib/items";
import { cleanSecret, isSecret, otpCode, type OtpEntry, readOtpText } from "../lib/totp";
import { Button, Confirm, copySecret, Empty, Field, Form, Head, IconButton, Mark, Modal, openFile, Pick, Problem, say, SecretField, useJob } from "../ui";
import { useItems, useVault } from "../VaultContext";

async function readQr(source: CanvasImageSource, width: number, height: number): Promise<string | null> {
  const { default: jsQR } = await import("jsqr");
  const scale = Math.min(1, 1600 / Math.max(width, height));
  const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(width * scale), height: Math.round(height * scale) });
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return jsQR(data, canvas.width, canvas.height)?.data ?? null;
}

function Scanner({ onRead }: { onRead: (text: string) => void }) {
  const [error, setError] = useState("");
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  useEffect(() => {
    if (!video) return;
    let stream: MediaStream | undefined;
    let timer = 0;
    let stopped = false;
    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (stopped) return stream.getTracks().forEach((t) => t.stop());
        video.srcObject = stream;
        await video.play();
        const look = async () => {
          const text = video.videoWidth ? await readQr(video, video.videoWidth, video.videoHeight) : null;
          if (stopped) return;
          if (text) onRead(text);
          else timer = window.setTimeout(look, 250);
        };
        void look();
      } catch {
        if (!stopped) setError("The camera could not be opened. Allow camera access, or choose a picture of the code instead.");
      }
    })();
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [video, onRead]);
  return (
    <>
      <video ref={setVideo} muted playsInline className="aspect-video w-full border bg-black object-cover" />
      <Problem>{error}</Problem>
    </>
  );
}

const BLANK: OtpEntry = { issuer: "", account: "", secret: "", algorithm: "SHA-1", digits: 6, period: 30 };

function CodeForm({ item, onClose }: { item?: Item<"totp">; onClose: () => void }) {
  const vault = useVault();
  const job = useJob();
  const existing = useItems("totp");
  const [d, setD] = useState(item?.data ?? BLANK);
  const [scanning, setScanning] = useState(false);
  const [found, setFound] = useState<OtpEntry[] | null>(null);

  const [take] = useState(() => (text: string) => {
    setScanning(false);
    try {
      const entries = readOtpText(text);
      if (entries.length === 1) setD(entries[0]);
      else setFound(entries);
      job.setError("");
    } catch (e) {
      job.setError(say(e));
    }
  });
  const fromPicture = async () => {
    const [file] = await openFile("image/*");
    if (!file) return;
    await job.run(async () => {
      const bitmap = await createImageBitmap(file).catch(() => null);
      const text = bitmap && (await readQr(bitmap, bitmap.width, bitmap.height));
      if (!text) throw new Error("No QR code was found in that picture. Try a sharper, closer screenshot.");
      take(text);
    });
  };

  if (found) {
    const have = new Set(existing.map((e) => e.data.secret));
    const fresh = found.filter((f) => !have.has(f.secret));
    return (
      <Modal title={`${found.length} codes found`} onClose={onClose}>
        <Form
          submit={fresh.length ? `Add ${fresh.length}` : "Close"} busy={job.busy} error={job.error} onCancel={onClose}
          onSubmit={async () => {
            if (!fresh.length || (await job.run(() => vault.add("totp", ...fresh)))) onClose();
          }}
        >
          <ul className="divide-y border">
            {found.map((f, i) => (
              <li key={i} className="flex justify-between gap-3 px-3 py-2 text-sm">
                <span className="truncate"><b>{f.issuer || "Unnamed"}</b> {f.account}</span>
                {have.has(f.secret) && <span className="shrink-0 text-muted-foreground">Already saved</span>}
              </li>
            ))}
          </ul>
        </Form>
      </Modal>
    );
  }

  return (
    <Modal title={item ? "Edit code" : "Add a 2FA code"} onClose={onClose} guard>
      <Form
        submit="Save" busy={job.busy} error={job.error} onCancel={onClose}
        onSubmit={async () => {
          const ok = await job.run(async () => {
            const secret = cleanSecret(d.secret);
            if (!isSecret(secret)) throw new Error("That setup key is not valid. It has only the letters A to Z and the numbers 2 to 7.");
            const next = { ...d, secret };
            await (item ? vault.update(item, next) : vault.add("totp", next));
          }, "Saved.");
          if (ok) onClose();
        }}
      >
        {!item && (
          <div className="grid gap-3 border-b pb-4">
            <div className="flex flex-wrap gap-2">
              <Button tone="line" onClick={() => setScanning((s) => !s)}><Camera className="h-4 w-4" /> {scanning ? "Stop camera" : "Scan with camera"}</Button>
              <Button tone="line" onClick={() => void fromPicture()}><ImageUp className="h-4 w-4" /> Choose a picture</Button>
            </div>
            {scanning && <Scanner onRead={take} />}
          </div>
        )}
        <Field label="Service" required placeholder="GitHub" value={d.issuer} onChange={(e) => setD({ ...d, issuer: e.target.value })} />
        <Field label="Account" placeholder="you@example.com" value={d.account} onChange={(e) => setD({ ...d, account: e.target.value })} />
        <SecretField
          label="Setup key" required value={d.secret} hint="The service shows this next to its QR code, often under “Can't scan it?”. You can paste an otpauth:// link too."
          onChange={(e) => (/^otpauth/i.test(e.target.value.trim()) ? take(e.target.value) : setD({ ...d, secret: e.target.value }))}
        />
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">Advanced settings</summary>
          <div className="mt-3 grid grid-cols-3 gap-3">
            <Pick label="Digits" options={["6", "7", "8"]} value={String(d.digits)} onChange={(e) => setD({ ...d, digits: +e.target.value })} />
            <Pick label="Seconds" options={["30", "60"]} value={String(d.period)} onChange={(e) => setD({ ...d, period: +e.target.value })} />
            <Pick label="Hash" options={["SHA-1", "SHA-256", "SHA-512"]} value={d.algorithm} onChange={(e) => setD({ ...d, algorithm: e.target.value as OtpEntry["algorithm"] })} />
          </div>
        </details>
      </Form>
    </Modal>
  );
}

function CodeCard({ item, now, onEdit, onDelete }: { item: Item<"totp">; now: number; onEdit: () => void; onDelete: () => void }) {
  const { data: d } = item;
  const step = Math.floor(now / 1000 / d.period);
  const left = d.period - (Math.floor(now / 1000) % d.period);
  const [code, setCode] = useState("");
  useEffect(() => {
    let current = true;
    otpCode(d, step * d.period * 1000).then((c) => current && setCode(c), () => current && setCode(""));
    return () => void (current = false);
  }, [d, step]);
  const half = Math.ceil(code.length / 2);
  return (
    <li className="min-w-0 border p-4">
      <div className="flex items-center gap-3">
        <Mark name={d.issuer} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-bold">{d.issuer || "Unnamed"}</h2>
          <p className="truncate text-xs text-muted-foreground">{d.account}</p>
        </div>
        <div className="-mr-2 flex">
          <IconButton label={`Edit ${d.issuer}`} onClick={onEdit}><Pencil className="h-4 w-4" /></IconButton>
          <IconButton label={`Delete ${d.issuer}`} onClick={onDelete}><Trash2 className="h-4 w-4" /></IconButton>
        </div>
      </div>
      <button type="button" disabled={!code} onClick={() => void copySecret(code, "Code")} aria-label={`Copy the code for ${d.issuer}`} className="mt-3 flex w-full items-center justify-between border bg-accent px-4 py-3 hover:border-[hsl(var(--strong))]">
        <span data-code={code} className="mono text-2xl font-semibold tracking-widest">{code ? `${code.slice(0, half)} ${code.slice(half)}` : "------"}</span>
        <span className="text-sm tabular-nums text-muted-foreground">{left}s</span>
      </button>
      <div aria-hidden className="h-1 bg-border">
        <div className="h-full bg-[hsl(var(--tint))]" style={{ width: `${(left / d.period) * 100}%` }} />
      </div>
    </li>
  );
}

const MOVES: [string, string][] = [
  ["Google Authenticator", "Open the app, then the menu, Transfer accounts, Export accounts. Take a picture of the QR code it shows, or point this device's camera at it. All codes come over at once."],
  ["Microsoft Authenticator or Authy", "Neither app exports its codes. For each account, sign in to the service, turn two-step verification off and on again, and scan the new QR code here."],
  ["Apple Passwords", "Open the account, choose Edit, copy the setup key from the verification code, and paste it here."],
  ["Bitwarden, 1Password and others", "Export a CSV from the other app and import it in Settings, under Your data. Setup keys in the file come along."],
];

export default function Codes() {
  const vault = useVault();
  const codes = useItems("totp");
  const [now, setNow] = useState(() => Date.now());
  const [doing, setDoing] = useState<{ act: "add" } | { act: "edit" | "delete"; item: Item<"totp"> } | null>(null);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const add = <Button onClick={() => setDoing({ act: "add" })}><Plus className="h-4 w-4" /> Add code</Button>;
  return (
    <>
      <Head title="2FA codes" action={add}>The same six-digit codes an authenticator app shows, worked out on this device.</Head>
      {codes.length ? (
        <ul className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
          {codes.map((item) => <CodeCard key={item.id} item={item} now={now} onEdit={() => setDoing({ act: "edit", item })} onDelete={() => setDoing({ act: "delete", item })} />)}
        </ul>
      ) : (
        <Empty title="No codes yet" action={add}>Scan the QR code a service shows when you turn on two-step verification.</Empty>
      )}
      <section className="mt-10 border">
        <h2 className="border-b px-4 py-3 font-bold">Moving from another app</h2>
        {MOVES.map(([app, how]) => (
          <details key={app} className="border-b px-4 py-3 text-sm last:border-b-0">
            <summary className="cursor-pointer font-medium">{app}</summary>
            <p className="mt-2 max-w-[65ch] leading-relaxed text-muted-foreground">{how}</p>
          </details>
        ))}
      </section>
      {doing?.act === "add" && <CodeForm onClose={() => setDoing(null)} />}
      {doing?.act === "edit" && <CodeForm item={doing.item} onClose={() => setDoing(null)} />}
      {doing?.act === "delete" && (
        <Confirm title={`Delete the code for ${doing.item.data.issuer}?`} action="Delete" onClose={() => setDoing(null)} onConfirm={() => vault.remove(doing.item.id, "totp")}>
          Turn off two-step verification at {doing.item.data.issuer || "the service"} first, or you could be locked out of that account. This cannot be undone.
        </Confirm>
      )}
    </>
  );
}
