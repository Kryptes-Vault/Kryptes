/**
 * The Kryptes server. Vault items go straight from the browser to Supabase, so this only does what a browser cannot:
 * sign file uploads and downloads, keep the waiting period of an emergency sheet, open items an older version encrypted with the server's key, delete accounts, and send
 * sign-in emails. It keeps no sessions and stores nothing itself.
 */
import "dotenv/config";
import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import { deleteAccount } from "./account";
import { requireUser } from "./auth";
import { askToOpen, createSheet, sheetContents, sheetFile, sheetStatus } from "./emergency";
import { sendEmailHook } from "./emailHook";
import { legacyItems } from "./legacy";
import { limit } from "./limit";
import { mailReady } from "./mail";
import * as storage from "./storage";

export const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use((_req, res, next) => {
  res.set({ "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  next();
});

app.get(["/ping", "/health"], (_req, res) => void res.json({ status: "up", storage: storage.configured(), email: mailReady() }));

// Signature checks need the exact bytes, so this comes before the JSON parser
app.post("/api/auth/send-email-hook", express.raw({ type: () => true, limit: "100kb" }), sendEmailHook);

const origins = [process.env.FRONTEND_URL ?? "https://kryptes.vercel.app", "http://localhost:5173", "http://localhost:4173"].map((o) => o.replace(/\/$/, ""));
app.use(cors({ origin: origins, allowedHeaders: ["Content-Type", "Authorization"], maxAge: 600 }));

/** No account here: the sheet's key is the proof. It has 160 random bits, so guessing is hopeless and the limit is only against misuse. */
const bySheet = limit(200, (req) => String(req.body?.token ?? "").slice(0, 64));
app.use("/api/emergency", express.json({ limit: "10kb" }));
app.post("/api/emergency/status", bySheet, sheetStatus);
app.post("/api/emergency/request", bySheet, askToOpen);
app.post("/api/emergency/contents", bySheet, sheetContents);
app.post("/api/emergency/file", bySheet, sheetFile);

app.use("/api", requireUser, express.json({ limit: "10kb" }));

const files = limit(300);
app.use("/api/vault/documents", (_req, res, next) => {
  if (storage.configured()) return next();
  res.status(503).json({ error: "File storage is not set up on the server yet." });
});
app.post("/api/vault/documents/upload-url", files, async (_req, res) => {
  const objectKey = `${res.locals.userId}/${crypto.randomUUID()}`;
  res.json({ objectKey, uploadUrl: await storage.uploadUrl(objectKey) });
});

/** Every stored file sits under its owner's id, so the path itself says who may touch it. */
function ownKey(req: Request, res: Response): string | null {
  const key = String(req.query.objectKey ?? "");
  if (key.startsWith(`${res.locals.userId}/`) && /^[\w-]+\/[\w.-]+$/.test(key) && !key.endsWith("/..")) return key;
  res.status(404).json({ error: "That file does not exist." });
  return null;
}
app.get("/api/vault/documents/download-url", files, async (req, res) => {
  const key = ownKey(req, res);
  if (key) res.json({ downloadUrl: await storage.downloadUrl(key) });
});
app.delete("/api/vault/documents", files, async (req, res) => {
  const key = ownKey(req, res);
  if (!key) return;
  await storage.remove(key);
  res.json({ ok: true });
});

app.get("/api/vault/legacy", limit(60), legacyItems);
app.post("/api/emergency", limit(20), createSheet);
app.delete("/api/account", limit(10), deleteAccount);
app.use("/api", (_req, res) => void res.status(404).json({ error: "Not found." }));

// Express 5 sends rejected promises here. The person gets a plain sentence, the log gets the reason.
app.use((err: Error & { status?: number }, req: Request, res: Response, _next: NextFunction) => {
  const status = err.status && err.status < 500 ? err.status : 500;
  if (status === 500) console.error(`[${req.method} ${req.path}]`, err.message);
  if (!res.headersSent) res.status(status).json({ error: status === 500 ? "Something went wrong on the server. Try again." : "That request was not valid." });
});

const server = app.listen(Number(process.env.PORT ?? 4000), process.env.BIND_HOST ?? "0.0.0.0", () => {
  console.log(`Kryptes server is up on port ${process.env.PORT ?? 4000}`);
  for (const name of ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]) if (!process.env[name]) console.error(`${name} is not set. Nobody can sign in to this server.`);
  if (!storage.configured()) console.warn("R2_* is not set. Documents are unavailable.");
  if (!mailReady()) console.warn("No email settings. Sign-in emails and emergency sheets are unavailable.");
});
for (const signal of ["SIGTERM", "SIGINT"] as const)
  process.on(signal, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  });
