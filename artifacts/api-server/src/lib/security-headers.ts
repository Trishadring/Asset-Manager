import type { NextFunction, Request, Response } from "express";

/**
 * Content-Security-Policy for the ManaPick SPA served by this server.
 *
 * - Scripts only from our own origin (the production build has no inline scripts).
 * - Styles allow inline because Tailwind/Radix inject style attributes, plus
 *   Google Fonts' stylesheet host.
 * - Card art comes from Scryfall's CDN.
 * - XHR/fetch only to our own origin (the API proxies Manapool and Scryfall).
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: https://*.scryfall.io",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const HSTS = "max-age=31536000; includeSubDomains";

export function securityHeaders(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("X-XSS-Protection", "0");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader(
    "Permissions-Policy",
    "geolocation=(), microphone=(), camera=()",
  );
  res.setHeader("Content-Security-Policy", CONTENT_SECURITY_POLICY);
  // Browsers ignore HSTS over plain http, but only send it when the request
  // actually arrived over TLS (directly or via the trusted proxy).
  if (req.secure) res.setHeader("Strict-Transport-Security", HSTS);
  next();
}

const DEV_ORIGINS = ["http://localhost:5173", "http://localhost:8080"];

/**
 * Resolves the CORS allow-list. An explicit CORS_ORIGINS (comma separated,
 * whitespace tolerated) always wins. Without it, localhost origins are allowed
 * only outside production; in production the SPA is same-origin, so no
 * cross-origin callers are allowed.
 */
export function parseAllowedOrigins(
  configured: string | undefined,
  nodeEnv: string | undefined,
): string[] {
  if (configured !== undefined && configured.trim() !== "") {
    return configured
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean);
  }
  return nodeEnv === "production" ? [] : DEV_ORIGINS;
}
