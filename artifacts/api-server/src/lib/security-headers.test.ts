import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Request, Response } from "express";
import { ShipManapickOrderBody, ShipManapickOrderParams } from "@workspace/api-zod";
import {
  CONTENT_SECURITY_POLICY,
  parseAllowedOrigins,
  securityHeaders,
} from "./security-headers";

function run(secure: boolean) {
  const headers: Record<string, string> = {};
  let nexted = false;
  securityHeaders(
    { secure } as Request,
    { setHeader: (k: string, v: string) => (headers[k] = v) } as unknown as Response,
    () => {
      nexted = true;
    },
  );
  return { headers, nexted };
}

describe("securityHeaders", () => {
  it("sets CSP and baseline headers and continues", () => {
    const { headers, nexted } = run(false);
    assert.equal(nexted, true);
    assert.equal(headers["Content-Security-Policy"], CONTENT_SECURITY_POLICY);
    assert.equal(headers["X-Content-Type-Options"], "nosniff");
    assert.equal(headers["X-Frame-Options"], "DENY");
  });

  it("CSP blocks inline/remote scripts, plugins and framing", () => {
    assert.match(CONTENT_SECURITY_POLICY, /script-src 'self'(;|$)/);
    assert.match(CONTENT_SECURITY_POLICY, /object-src 'none'/);
    assert.match(CONTENT_SECURITY_POLICY, /frame-ancestors 'none'/);
    assert.match(CONTENT_SECURITY_POLICY, /connect-src 'self'(;|$)/);
  });

  it("sends HSTS only for secure requests", () => {
    assert.equal(run(false).headers["Strict-Transport-Security"], undefined);
    assert.match(
      run(true).headers["Strict-Transport-Security"] ?? "",
      /max-age=31536000/,
    );
  });
});

describe("parseAllowedOrigins", () => {
  it("trims and filters an explicit list", () => {
    assert.deepEqual(
      parseAllowedOrigins(" https://a.example , https://b.example,, ", "production"),
      ["https://a.example", "https://b.example"],
    );
  });

  it("allows localhost by default outside production", () => {
    assert.deepEqual(parseAllowedOrigins(undefined, "development"), [
      "http://localhost:5173",
      "http://localhost:8080",
    ]);
  });

  it("allows no cross-origin callers by default in production", () => {
    assert.deepEqual(parseAllowedOrigins(undefined, "production"), []);
    assert.deepEqual(parseAllowedOrigins("  ", "production"), []);
  });
});

describe("ship route input validation", () => {
  it("accepts ordinary order ids", () => {
    assert.equal(
      ShipManapickOrderParams.safeParse({ id: "a1b2-C3_d4" }).success,
      true,
    );
  });

  it("rejects ids that could alter the upstream URL", () => {
    for (const id of ["", "../x", "a/b", "a?b=1", "a%2Fb", "a b", "a#b", "x".repeat(65)]) {
      assert.equal(
        ShipManapickOrderParams.safeParse({ id }).success,
        false,
        `expected ${JSON.stringify(id)} to be rejected`,
      );
    }
  });

  it("caps tracking number length", () => {
    assert.equal(ShipManapickOrderBody.safeParse({ tracking_number: "9".repeat(64) }).success, true);
    assert.equal(ShipManapickOrderBody.safeParse({ tracking_number: "9".repeat(65) }).success, false);
  });
});
