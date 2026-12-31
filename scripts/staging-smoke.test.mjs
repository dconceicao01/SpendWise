import assert from "node:assert/strict";
import test from "node:test";
import { runStagingSmoke } from "./staging-smoke.mjs";

const webOrigin = "https://spendwise-staging.example.test";
const apiOrigin = "https://spendwise-api-staging.example.test";

function healthyFetch(overrides = {}) {
  return async (input, options = {}) => {
    const url = new URL(input);
    if (url.origin === webOrigin) {
      if (url.pathname === overrides.missingDeepLink) {
        return new Response("Not found", { status: 404 });
      }
      if (
        url.pathname === "/.well-known/assetlinks.json" &&
        !overrides.missingAssetLinks
      ) {
        return Response.json([
          { target: { package_name: "com.dconceicao01.spendwise" } },
        ]);
      }
      return new Response("<!doctype html><html><body>SpendWise</body></html>", {
        headers: {
          "content-type": "text/html; charset=utf-8",
          "content-security-policy":
            overrides.policy ??
            `default-src 'self'; connect-src 'self' ${apiOrigin}; frame-ancestors 'none'`,
        },
      });
    }
    if (url.pathname === "/api/v1/health" && options.method === "OPTIONS") {
      return new Response(null, {
        status: 200,
        headers: {
          "access-control-allow-origin": overrides.allowedOrigin ?? webOrigin,
          "access-control-allow-methods": "GET, POST, OPTIONS",
          "access-control-allow-headers":
            overrides.allowedHeaders ?? "authorization, content-type, apikey",
        },
      });
    }
    if (url.pathname === "/api/v1/health") {
      return Response.json({ status: "UP" });
    }
    if (url.pathname === "/api/v1/budgets") {
      return new Response(null, {
        status: overrides.protectedStatus ?? 401,
        headers: { "access-control-allow-origin": webOrigin },
      });
    }
    throw new Error("Unexpected smoke request");
  };
}

test("passes when web, API health, CORS, and anonymous protection are healthy", async () => {
  const messages = [];
  await runStagingSmoke({
    webUrl: webOrigin,
    apiUrl: apiOrigin,
    fetchImpl: healthyFetch(),
    log: (message) => messages.push(message),
  });
  assert.equal(messages.length, 10);
});

test("fails when a direct auth callback or invitation link is missing", async () => {
  for (const path of [
    "/auth/callback",
    "/auth/reset-password",
    "/invitations/accept",
    "/trips/accept",
  ]) {
    await assert.rejects(
      runStagingSmoke({
        webUrl: webOrigin,
        apiUrl: apiOrigin,
        fetchImpl: healthyFetch({ missingDeepLink: path }),
        log: () => {},
      }),
      (error) => error.message.includes(`deep link ${path}`),
    );
  }
});

test("fails when the Android link association falls back to the web page", async () => {
  await assert.rejects(
    runStagingSmoke({
      webUrl: webOrigin,
      apiUrl: apiOrigin,
      fetchImpl: healthyFetch({ missingAssetLinks: true }),
      log: () => {},
    }),
    /Android link association file/,
  );
});

test("fails when the web security headers are missing or leave the API out", async () => {
  for (const policy of ["", "connect-src 'self'; frame-ancestors 'none'"]) {
    await assert.rejects(
      runStagingSmoke({
        webUrl: webOrigin,
        apiUrl: apiOrigin,
        fetchImpl: healthyFetch({ policy }),
        log: () => {},
      }),
      /security headers/,
    );
  }
});

test("rejects a non-HTTPS staging origin before making a request", async () => {
  await assert.rejects(
    runStagingSmoke({
      webUrl: "http://spendwise-staging.example.test",
      apiUrl: apiOrigin,
      fetchImpl: healthyFetch(),
      log: () => {},
    }),
    /public HTTPS origin/,
  );
});

test("fails when the API CORS allowlist does not match the staging web origin", async () => {
  await assert.rejects(
    runStagingSmoke({
      webUrl: webOrigin,
      apiUrl: apiOrigin,
      fetchImpl: healthyFetch({ allowedOrigin: "https://other.example.test" }),
      log: () => {},
    }),
    /CORS preflight/,
  );
});

test("fails when the protected API route accepts an anonymous request", async () => {
  await assert.rejects(
    runStagingSmoke({
      webUrl: webOrigin,
      apiUrl: apiOrigin,
      fetchImpl: healthyFetch({ protectedStatus: 200 }),
      log: () => {},
    }),
    /reject unauthenticated requests with 401/,
  );
});

test("retries a transient API cold start once", async () => {
  const fallback = healthyFetch();
  let attempts = 0;
  await runStagingSmoke({
    webUrl: webOrigin,
    apiUrl: apiOrigin,
    fetchImpl: async (url, options) => {
      if (new URL(url).pathname === "/api/v1/health" && !options.method && attempts++ === 0) {
        return new Response(null, { status: 503 });
      }
      return fallback(url, options);
    },
    log: () => {},
  });
  assert.equal(attempts, 2);
});

test("fails if the health endpoint remains unavailable after retry", async () => {
  const fallback = healthyFetch();
  await assert.rejects(runStagingSmoke({
    webUrl: webOrigin,
    apiUrl: apiOrigin,
    fetchImpl: async (url, options) => {
      if (new URL(url).pathname === "/api/v1/health" && !options.method) {
        return new Response(null, { status: 503 });
      }
      return fallback(url, options);
    },
    log: () => {},
  }), /health endpoint did not return JSON success/);
});
