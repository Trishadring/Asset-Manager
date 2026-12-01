import assert from "node:assert/strict";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import cookieParser from "cookie-parser";
import express from "express";

let server: Server;
let baseUrl: string;

before(async () => {
  // The logger reads these at import time and pino-pretty can't be resolved
  // from the bundled test output, so set them before loading the router.
  process.env["NODE_ENV"] = "production";
  process.env["LOG_LEVEL"] = "silent";
  const { default: manapickRouter } = await import("./manapick");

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

function post(path: string, body: unknown) {
  return fetch(`${baseUrl}/api${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("ManaPick routes without a Manapool session", () => {
  it("POST /manapick/enrich returns 401", async () => {
    const res = await post("/manapick/enrich", { cards: [] });
    assert.equal(res.status, 401);
  });

  it("POST /manapick/orders/:id/ship returns 401", async () => {
    const res = await post("/manapick/orders/abc123/ship", {
      tracking_number: "9400",
    });
    assert.equal(res.status, 401);
  });
});
