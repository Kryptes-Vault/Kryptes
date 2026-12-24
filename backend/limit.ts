import type { Request, Response } from "express";
import { rateLimit } from "express-rate-limit";

/** Counted per account. The web app reaches this server through one proxy, so counting by address would mix everyone together. */
export const limit = (max: number, by: (req: Request, res: Response) => string = (_req, res) => res.locals.userId) =>
  rateLimit({
    windowMs: 15 * 60_000,
    limit: max,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    keyGenerator: (req, res) => by(req as Request, res as unknown as Response),
    message: { error: "Too many requests. Wait a few minutes and try again." },
  });
