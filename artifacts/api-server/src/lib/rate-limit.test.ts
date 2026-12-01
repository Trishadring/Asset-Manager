import assert from "node:assert/strict";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import express from "express";
import { createRateLimiter } from "./rate-limit";

function listen(app: express.Express): Promise<{ server: Server; url: string }> {
  return new Promise((resolve) => {
    const server = app.listen(0, "127.0.0.1", () => {
      resolve({
        server,
        url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
      });
    });
  });
}

describe("createRateLimiter", () => {
  let server: Server;
  let url: string;

  before(async () => {
    const app = express();
    app.use(createRateLimiter({ windowMs: 60_000, limit: 2 }));
    app.get("/ping", (_req, res) => {
      res.json({ ok: true });
    });
    ({ server, url } = await listen(app));
  });

  after(() => {
    server.close();
  });

  it("allows requests up to the limit and reports the remaining quota", async () => {
    const first = await fetch(`${url}/ping`);
    assert.equal(first.status, 200);
    assert.ok(first.headers.get("ratelimit"), "standard RateLimit header");
    assert.ok(first.headers.get("ratelimit-policy"));
    assert.equal(first.headers.get("x-ratelimit-limit"), null);
    assert.equal((await fetch(`${url}/ping`)).status, 200);
  });

  it("rejects requests over the limit with 429, Retry-After and a JSON error", async () => {
    const res = await fetch(`${url}/ping`);
    assert.equal(res.status, 429);
    assert.ok(Number(res.headers.get("retry-after")) > 0);
    const body = (await res.json()) as { error: string };
    assert.match(body.error, /too many requests/i);
  });
});

describe("rate limits on the API", () => {
  let server: Server;
  let url: string;

  before(async () => {
    // The logger reads these at import time and pino-pretty can't be resolved
    // from the bundled test output, so set them before loading the app.
    process.env["NODE_ENV"] = "production";
    process.env["LOG_LEVEL"] = "silent";
    const { default: app } = await import("../app");
    ({ server, url } = await listen(app));
  });

  after(() => {
    server.close();
  });

  async function statuses(path: string, count: number, init: RequestInit = {}) {
    const result: number[] = [];
    for (let i = 0; i < count; i++) {
      const res = await fetch(`${url}${path}`, { redirect: "manual", ...init });
      await res.arrayBuffer();
      result.push(res.status);
    }
    return result;
  }

  it("limits /api/manapick/orders to 10 requests a minute", async () => {
    const result = await statuses("/api/manapick/orders", 11);
    assert.deepEqual(result.slice(0, 10), Array(10).fill(401));
    assert.equal(result[10], 429);
  });

  it("limits the OAuth callback to 30 requests per 15 minutes", async () => {
    const result = await statuses("/api/manapick/oauth/callback", 31);
    assert.ok(result.slice(0, 30).every((status) => status === 302));
    assert.equal(result[30], 429);
  });

  it("limits POST /api/manapick/enrich to 60 requests a minute", async () => {
    const init = {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifiers: [] }),
    };
    const result = await statuses("/api/manapick/enrich", 61, init);
    assert.ok(result.slice(0, 60).every((status) => status === 401));
    assert.equal(result[60], 429);
  });

  it("applies a stricter route limit without affecting other routes", async () => {
    const res = await fetch(`${url}/api/healthz`);
    assert.equal(res.status, 200);
    assert.ok(res.headers.get("ratelimit"));
  });
});
