import assert from "node:assert/strict";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import cookieParser from "cookie-parser";
import express from "express";
import {
  SESSION_COOKIE,
  deriveEncryptionKey,
  encryptSession,
} from "../lib/session-cookie";

const COOKIE_SECRET = "test-cookie-encryption-key-0123456789abcdef";

let server: Server;
let baseUrl: string;
let sessionCookie: string;

before(async () => {
  // The logger reads these at import time and pino-pretty can't be resolved
  // from the bundled test output, so set them before loading the router.
  process.env["NODE_ENV"] = "production";
  process.env["LOG_LEVEL"] = "silent";
  process.env["COOKIE_ENCRYPTION_KEY"] = COOKIE_SECRET;
  const { default: manapickRouter } = await import("./manapick");

  const key = deriveEncryptionKey(COOKIE_SECRET);
  assert.ok(key);
  const value = encryptSession(
    {
      connection: {
        accessToken: "test-access-token",
        expiresAt: Date.now() + 60 * 60 * 1000,
        scopes: "orders:read orders:write",
      },
    },
    key,
  );
  sessionCookie = `${SESSION_COOKIE}=${value}`;

  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use("/api", manapickRouter);
  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", () => resolve());
  });
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(() => {
  server.close();
});

function request(
  method: "GET" | "POST",
  path: string,
  options: { body?: unknown; cookie?: string } = {},
) {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.cookie) headers["Cookie"] = options.cookie;
  return fetch(`${baseUrl}/api${path}`, {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

const validEnrichBody = {
  identifiers: [{ key: "a", name: "Lightning Bolt" }],
};

describe("ManaPick routes without a Manapool session", () => {
  it("GET /manapick/sets returns 401", async () => {
    const res = await request("GET", "/manapick/sets");
    assert.equal(res.status, 401);
  });

  it("POST /manapick/enrich returns 401 for a valid body", async () => {
    const res = await request("POST", "/manapick/enrich", {
      body: validEnrichBody,
    });
    assert.equal(res.status, 401);
  });

  it("POST /manapick/enrich returns 401 for an invalid body", async () => {
    const res = await request("POST", "/manapick/enrich", {
      body: { cards: [] },
    });
    assert.equal(res.status, 401);
  });

  it("rejects a forged or tampered session cookie", async () => {
    const forged = `${SESSION_COOKIE}=v1.${Buffer.alloc(64, 1).toString("base64url")}`;
    for (const [method, path, body] of [
      ["GET", "/manapick/sets", undefined],
      ["POST", "/manapick/enrich", validEnrichBody],
    ] as const) {
      const res = await request(method, path, { body, cookie: forged });
      assert.equal(res.status, 401, `${method} ${path}`);
    }
  });

  it("POST /manapick/orders/:id/ship returns 401", async () => {
    const res = await request("POST", "/manapick/orders/abc123/ship", {
      body: { tracking_number: "9400" },
    });
    assert.equal(res.status, 401);
  });
});

describe("ManaPick routes with a Manapool session", () => {
  it("POST /manapick/enrich passes auth and validates the body", async () => {
    // An invalid body returns 400 after auth, without calling Scryfall.
    const res = await request("POST", "/manapick/enrich", {
      body: { cards: [] },
      cookie: sessionCookie,
    });
    assert.equal(res.status, 400);
  });

  it("POST /manapick/enrich with no identifiers returns empty results", async () => {
    const res = await request("POST", "/manapick/enrich", {
      body: { identifiers: [] },
      cookie: sessionCookie,
    });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { results: {} });
  });
});
