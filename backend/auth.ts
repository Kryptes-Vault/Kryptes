import type { NextFunction, Request, Response } from "express";
import { admin } from "./supabaseAdmin";

/** Supabase has already checked the signature by the time this reads the token. */
const level = (token: string) => JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).aal;

/** Who is asking comes from their Supabase token, never from anything else in the request. */
export async function requireUser(req: Request, res: Response, next: NextFunction) {
  const token = /^Bearer (.+)$/.exec(req.get("authorization") ?? "")?.[1];
  if (!token) return void res.status(401).json({ error: "Sign in first." });
  const { data, error } = await admin().auth.getUser(token);
  if (error && (error.status === undefined || error.status >= 500 || error.status === 0)) throw new Error(`Supabase auth: ${error.message}`);
  if (error || !data.user) return void res.status(401).json({ error: "Your session has ended. Sign in again." });
  if (data.user.factors?.some((f) => f.status === "verified") && level(token) !== "aal2")
    return void res.status(403).json({ error: "Finish two-step sign-in first." });
  res.locals.userId = data.user.id;
  res.locals.email = data.user.email;
  next();
}
