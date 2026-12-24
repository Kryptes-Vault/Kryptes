import { type DragEvent, useEffect, useMemo, useRef, useState } from "react";
import { Download, FileText, FolderPlus, Pencil, Search, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { getObject, MAX_FILE, putObject, removeObject } from "../lib/api";
import { openFile as decryptFile, sealFile } from "../lib/crypto";
import { type DocumentData, type Item, logAction, Unsure } from "../lib/items";
import { pdfToImages } from "../lib/pdf";
import { save } from "../lib/transfer";
import { Button, Confirm, Empty, Field, Form, Head, IconButton, Modal, openFile, Pick, Problem, say, useJob } from "../ui";
import { useItems, useVault } from "../VaultContext";

type Doc = Item<"zk_document">;
type Format = "pdf" | "png" | "jpeg" | "webp" | "docx";
const ACCEPT: Record<string, string> = { "application/pdf": "PDF", "image/png": "PNG", "image/jpeg": "JPG", "image/webp": "WebP" };
const isImage = (d: DocumentData) => d.mime.startsWith("image/");
const size = (n: number) => (n < 1024 ** 2 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 ** 2).toFixed(1)} MB`);

const openDoc = async (d: DocumentData, fetchFile = getObject) => decryptFile(await fetchFile(d.objectKey), d.fileKey, d.mime);

/** Decrypts the small previews one after another, so a full folder does not start dozens of downloads. */
let queue: Promise<unknown> = Promise.resolve();
function Thumb({ doc }: { doc: Doc }) {
  const [url, setUrl] = useState("");
  const { objectKey, fileKey, mime } = doc.data;
  useEffect(() => {
    if (!mime.startsWith("image/")) return;
    let made = "";
    let gone = false;
    queue = queue.then(async () => {
      if (gone) return;
      const blob = await openDoc({ objectKey, fileKey, mime } as DocumentData).catch(() => null);
      if (blob && !gone) setUrl((made = URL.createObjectURL(blob)));
    });
    return () => {
      gone = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [objectKey, fileKey, mime]);
  return url ? <img src={url} alt="" className="h-full w-full object-cover" /> : <FileText aria-hidden className="h-9 w-9 text-[hsl(var(--strong))]" strokeWidth={1.25} />;
}

/** PDFs are drawn page by page here, because phones do not show them inside a page and the browser's viewer would need a looser security policy. */
export function Preview({ doc, onClose, fetchFile }: { doc: Doc; onClose: () => void; fetchFile?: typeof getObject }) {
  const get = useRef(fetchFile);
  const [pages, setPages] = useState<string[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    let made: string[] = [];
    let gone = false;
    (async () => {
      const blob = await openDoc(doc.data, get.current);
      const pictures = isImage(doc.data) ? [blob] : await pdfToImages(await blob.arrayBuffer(), "image/jpeg");
      if (gone) return;
      made = pictures.map((p) => URL.createObjectURL(p));
      setPages(made);
    })().catch((e) => !gone && setError(say(e)));
    return () => {
      gone = true;
      made.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [doc]);
  return (
    <Modal title={doc.data.name} onClose={onClose} wide>
      <Problem>{error}</Problem>
      {!pages.length && !error && <p role="status" className="py-20 text-center text-sm text-muted-foreground">Decrypting on this device…</p>}
      <div className="grid gap-4">
        {pages.map((url, i) => <img key={url} src={url} alt={pages.length > 1 ? `Page ${i + 1} of ${pages.length}` : doc.data.name} className={isImage(doc.data) ? "mx-auto max-h-[70dvh] object-contain" : "w-full border"} />)}
      </div>
    </Modal>
  );
}

function SaveAs({ doc, onClose }: { doc: Doc; onClose: () => void }) {
  const { userId } = useVault();
  const job = useJob();
  const own = doc.data.mime === "application/pdf" ? "pdf" : (doc.data.mime.slice(6) as Format);
  const [format, setFormat] = useState<Format>(own);
  const choices: [string, string][] = (isImage(doc.data) ? ["png", "jpeg", "webp", "pdf", "docx"] : ["pdf", "png", "jpeg", "webp"]).map((f) => [
    f, `${{ pdf: "PDF", png: "PNG image", jpeg: "JPG image", webp: "WebP image", docx: "Word document" }[f]}${f === own ? " (original)" : ""}`,
  ]);
  const run = async () => {
    const blob = await openDoc(doc.data);
    const base = doc.data.name.replace(/\.[^.]+$/, "");
    const ext = format === "jpeg" ? "jpg" : format;
    if (format === own) save(blob, doc.data.name);
    else if (own === "pdf") {
      const pages = await pdfToImages(await blob.arrayBuffer(), `image/${format as "png" | "jpeg" | "webp"}`);
      pages.forEach((p, i) => save(p, pages.length > 1 ? `${base}-${i + 1}.${ext}` : `${base}.${ext}`));
    } else {
      const { convertPicture } = await import("../lib/convert");
      save(await convertPicture(blob, format), `${base}.${ext}`);
    }
    void logAction(userId, "download", "zk_document", doc.id);
  };
  return (
    <Modal title={`Download ${doc.data.name}`} onClose={onClose}>
      <Form submit="Download" busy={job.busy} error={job.error} onCancel={onClose} onSubmit={async () => (await job.run(run)) && onClose()}>
        <Pick
          label="Format" options={choices} value={format} onChange={(e) => setFormat(e.target.value as Format)}
        />
        {own === "pdf" && format !== "pdf" && <p className="text-sm text-muted-foreground">Each page becomes one image.</p>}
      </Form>
    </Modal>
  );
}

function Edit({ doc, onClose }: { doc: Doc; onClose: () => void }) {
  const vault = useVault();
  const job = useJob();
  const [name, setName] = useState(doc.data.name);
  const [folder, setFolder] = useState(doc.data.folder);
  return (
    <Modal title="Rename or move" onClose={onClose}>
      <Form submit="Save" busy={job.busy} error={job.error} onCancel={onClose} onSubmit={async () => (await job.run(() => vault.update(doc, { ...doc.data, name: name.trim(), folder }))) && onClose()}>
        <Field label="Name" required autoFocus value={name} onChange={(e) => setName(e.target.value)} />
        <Pick label="Folder" options={vault.prefs.folders} value={folder} onChange={(e) => setFolder(e.target.value)} />
      </Form>
    </Modal>
  );
}

function NewFolder({ onClose, onMade }: { onClose: () => void; onMade: (name: string) => void }) {
  const vault = useVault();
  const job = useJob();
  const [name, setName] = useState("");
  return (
    <Modal title="New folder" onClose={onClose}>
      <Form
        submit="Create" busy={job.busy} error={job.error} onCancel={onClose}
        onSubmit={async () => {
          const clean = name.trim();
          const ok = await job.run(async () => {
            if (vault.prefs.folders.some((f) => f.toLowerCase() === clean.toLowerCase())) throw new Error("There is already a folder with that name.");
            await vault.setPrefs({ folders: [...vault.prefs.folders, clean] });
          });
          if (!ok) return;
          onMade(clean);
          onClose();
        }}
      >
        <Field label="Name" required autoFocus maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
      </Form>
    </Modal>
  );
}

const ALL = "All documents";

export default function Documents() {
  const vault = useVault();
  const docs = useItems("zk_document");
  const [folder, setFolder] = useState(ALL);
  const [query, setQuery] = useState("");
  const [drag, setDrag] = useState(false);
  const [uploading, setUploading] = useState<string[]>([]);
  const [doing, setDoing] = useState<{ act: "open" | "save" | "edit" | "delete"; doc: Doc } | { act: "folder" } | null>(null);
  const [slow, setSlow] = useState(false);
  const busy = uploading.length > 0;
  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(() => setSlow(true), 6000);
    const stay = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", stay);
    return () => {
      clearTimeout(timer);
      setSlow(false);
      window.removeEventListener("beforeunload", stay);
    };
  }, [busy]);
  const target = useRef(folder);
  target.current = folder === ALL ? "General" : folder;

  const shown = useMemo(
    () => docs.filter(({ data: d }) => (folder === ALL || d.folder === folder) && d.name.toLowerCase().includes(query.trim().toLowerCase())),
    [docs, folder, query],
  );

  const upload = async (files: File[]) => {
    const into = target.current;
    for (const file of files) {
      if (!ACCEPT[file.type]) {
        toast.error(`${file.name} was not added. Kryptes takes PDF, PNG, JPG and WebP files.`);
        continue;
      }
      if (file.size > MAX_FILE) {
        toast.error(`${file.name} was not added. The limit is 25 MB a file.`);
        continue;
      }
      setUploading((u) => [...u, file.name]);
      try {
        const { blob, key } = await sealFile(await file.arrayBuffer());
        const objectKey = await putObject(blob);
        try {
          await vault.add("zk_document", { name: file.name, folder: into, mime: file.type, size: file.size, fileKey: key, objectKey });
        } catch (e) {
          // Without its record nobody can ever open the stored file, so do not leave it behind
          if (!(e instanceof Unsure)) await removeObject(objectKey).catch(() => {});
          throw e;
        }
        toast.success(`${file.name} added.`);
      } catch (e) {
        toast.error(`${file.name}: ${say(e)}`);
      } finally {
        setUploading((u) => u.filter((n, i) => i !== u.indexOf(file.name)));
      }
    }
  };
  const choose = async () => upload(await openFile(Object.keys(ACCEPT).join(","), true));
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setDrag(false);
    void upload([...e.dataTransfer.files]);
  };
  const add = <Button busy={uploading.length > 0} onClick={() => void choose()}>{!uploading.length && <Upload className="h-4 w-4" />} {uploading.length ? `Adding ${uploading[0].slice(0, 24)}` : "Add documents"}</Button>;
  const count = (f: string) => (f === ALL ? docs.length : docs.filter((d) => d.data.folder === f).length);

  return (
    <div onDragOver={(e) => (e.preventDefault(), setDrag(true))} onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDrag(false)} onDrop={drop} className={cn(drag && "outline-dashed outline-2 outline-offset-8 outline-[hsl(var(--tint))]")}>
      <Head title="Documents" action={add}>Each file is encrypted on this device with its own key. Names and folders are encrypted too.</Head>

      {slow && <p role="status" className="mb-5 border bg-accent px-3 py-2 text-sm">Still adding. This can take up to a minute while the server starts. Keep this page open.</p>}

      <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="Folders">
        {[ALL, ...vault.prefs.folders].map((f) => (
          <button key={f} type="button" aria-pressed={folder === f} onClick={() => setFolder(f)} className={cn("border px-3 py-1.5 text-sm font-medium", folder === f ? "border-[hsl(var(--tint))] bg-[hsl(var(--tint))] text-white" : "hover:bg-accent")}>
            {f} <span className={folder === f ? "" : "text-muted-foreground"}>{count(f)}</span>
          </button>
        ))}
        <button type="button" onClick={() => setDoing({ act: "folder" })} className="inline-flex items-center gap-1.5 border border-dashed line-strong px-3 py-1.5 text-sm font-medium hover:bg-accent">
          <FolderPlus className="h-4 w-4" /> New folder
        </button>
      </div>
      {docs.length > 0 && (
        <div className="relative mb-5">
          <Search aria-hidden className="absolute left-3 top-3.5 h-4 w-4 text-muted-foreground" />
          <input type="search" aria-label="Search documents" placeholder="Search" className="field !pl-9" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
      )}

      {shown.length ? (
        <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 2xl:grid-cols-4">
          {shown.map((doc) => (
            <li key={doc.id} className="min-w-0 border">
              <button type="button" onClick={() => setDoing({ act: "open", doc })} aria-label={`Open ${doc.data.name}`} className="grid-paper grid aspect-[4/3] w-full place-items-center overflow-hidden border-b hover:opacity-90">
                <Thumb doc={doc} />
              </button>
              <div className="p-3">
                <h2 className="truncate text-sm font-bold" title={doc.data.name}>{doc.data.name}</h2>
                <p className="truncate text-xs text-muted-foreground">{ACCEPT[doc.data.mime] ?? "File"}, {size(doc.data.size)}, {doc.data.folder}</p>
                <div className="-mx-2 mt-1 flex">
                  <IconButton label={`Download ${doc.data.name}`} onClick={() => setDoing({ act: "save", doc })}><Download className="h-4 w-4" /></IconButton>
                  <IconButton label={`Rename or move ${doc.data.name}`} onClick={() => setDoing({ act: "edit", doc })}><Pencil className="h-4 w-4" /></IconButton>
                  <IconButton label={`Delete ${doc.data.name}`} onClick={() => setDoing({ act: "delete", doc })}><Trash2 className="h-4 w-4" /></IconButton>
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <Empty title={query ? "Nothing matches" : "Nothing here yet"} action={!query && add}>
          {query ? "Try another word or folder." : "Drop files anywhere on this page. PDF, PNG, JPG and WebP, up to 25 MB each."}
        </Empty>
      )}

      {doing?.act === "folder" && <NewFolder onClose={() => setDoing(null)} onMade={setFolder} />}
      {doing?.act === "open" && <Preview doc={doing.doc} onClose={() => setDoing(null)} />}
      {doing?.act === "save" && <SaveAs doc={doing.doc} onClose={() => setDoing(null)} />}
      {doing?.act === "edit" && <Edit doc={doing.doc} onClose={() => setDoing(null)} />}
      {doing?.act === "delete" && (
        <Confirm
          title={`Delete ${doing.doc.data.name}?`} action="Delete" onClose={() => setDoing(null)}
          onConfirm={async () => {
            await removeObject(doing.doc.data.objectKey);
            await vault.remove(doing.doc.id, "zk_document");
          }}
        >
          The file is removed from your vault and from storage. This cannot be undone.
        </Confirm>
      )}
    </div>
  );
}
