import type { RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";

const MINUTE_MS = 60 * 1000;

type LimiterOptions = {
  /** Length of the counting window. */
  windowMs: number;
  /** Maximum requests per client IP within the window. */
  limit: number;
};

/**
 * Creates a per-client-IP rate limiter that answers over-limit requests with
 * 429, a `Retry-After` header, and the API's `{ error }` JSON envelope.
 *
 * Counters are held in memory, so limits apply per server instance. The client
 * IP comes from `req.ip`, which honors the app's `trust proxy` setting.
 */
export function createRateLimiter({
  windowMs,
  limit,
}: LimiterOptions): RequestHandler {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: "Too many requests. Please slow down and try again shortly." },
  });
}

/** Baseline for every `/api` request, including health checks. */
export const apiLimiter = createRateLimiter({ windowMs: MINUTE_MS, limit: 240 });

/** Starting and finishing the Manapool OAuth flow; a human does this rarely. */
export const oauthLimiter = createRateLimiter({
  windowMs: 15 * MINUTE_MS,
  limit: 30,
});

/** Each call fans out into many upstream Manapool requests. */
export const ordersLimiter = createRateLimiter({
  windowMs: MINUTE_MS,
  limit: 10,
});

/** Proxies to Scryfall; the client sends one request per 75 cards. */
export const enrichLimiter = createRateLimiter({
  windowMs: MINUTE_MS,
  limit: 60,
});

export const setsLimiter = createRateLimiter({ windowMs: MINUTE_MS, limit: 30 });

/** Mutates Manapool orders; the client ships one order per request. */
export const shipLimiter = createRateLimiter({
  windowMs: MINUTE_MS,
  limit: 120,
});

/** Static assets and the SPA fallback; a page load requests a handful of files. */
export const staticLimiter = createRateLimiter({
  windowMs: MINUTE_MS,
  limit: 300,
});
