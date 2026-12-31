import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const REQUEST_TIMEOUT_MS = 10_000;
const WEB_DEEP_LINKS = [
  "/auth/callback",
  "/auth/reset-password",
  "/invitations/accept",
  "/trips/accept",
];

function parseStagingOrigin(value, name) {
  if (!value) {
    throw new Error(`${name} is not configured in the GitHub staging environment`);
  }

  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} must be a valid HTTPS origin`);
  }

  if (
    url.protocol !== "https:" ||
    !url.hostname ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash ||
    url.hostname === "localhost" ||
    url.hostname === "127.0.0.1"
  ) {
    throw new Error(`${name} must be a public HTTPS origin without a path or credentials`);
  }

  return url.origin;
}

async function request(fetchImpl, url, options, label, timeoutMs = REQUEST_TIMEOUT_MS) {
  try {
    return await fetchImpl(url, {
      ...options,
      signal: AbortSignal.timeout(timeoutMs),
      redirect: "error",
    });
  } catch {
    throw new Error(`${label} request failed; check the staging URL and deployment`);
  }
}

async function requestHealth(fetchImpl, apiOrigin, log) {
  // The pilot API can scale to zero. Allow one retry after a cold start.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await request(
        fetchImpl,
        apiOrigin + "/api/v1/health",
        { headers: { Accept: "application/json" } },
        "API health",
        30000,
      );
      if (![502, 503, 504].includes(response.status) || attempt === 1) return response;
    } catch (error) {
      if (attempt === 1) throw error;
    }
    log("WARN API health retry after a possible cold start");
  }
}

function assertAllowedHeaders(response, expectedHeaders) {
  const allowedHeaders = new Set(
    (response.headers.get("access-control-allow-headers") ?? "")
      .split(",")
      .map((header) => header.trim().toLowerCase())
      .filter(Boolean),
  );
  const missing = expectedHeaders.filter((header) => !allowedHeaders.has(header));
  if (missing.length) {
    throw new Error("API CORS does not allow the headers required by the app");
  }
}

export async function runStagingSmoke({
  webUrl,
  apiUrl,
  fetchImpl = globalThis.fetch,
  log = console.log,
}) {
  const webOrigin = parseStagingOrigin(webUrl, "STAGING_WEB_URL");
  const apiOrigin = parseStagingOrigin(apiUrl, "STAGING_API_URL");

  const webResponse = await request(fetchImpl, `${webOrigin}/`, {}, "Web");
  const contentType = webResponse.headers.get("content-type") ?? "";
  const document = await webResponse.text();
  if (
    !webResponse.ok ||
    !contentType.toLowerCase().includes("text/html") ||
    !/<html(?:\s|>)/i.test(document)
  ) {
    throw new Error("Web staging did not return an HTML application document");
  }
  log("PASS web application responds with HTML");

  // The browser refuses to call an address that this header does not list, so it
  // has to follow the API when that moves.
  const policy = webResponse.headers.get("content-security-policy") ?? "";
  const connections = policy
    .split(";")
    .map((directive) => directive.trim().split(/\s+/))
    .find(([name]) => name === "connect-src");
  if (!connections?.includes(apiOrigin) || !policy.includes("frame-ancestors 'none'")) {
    throw new Error("Web staging security headers are missing or do not allow the staging API");
  }
  log("PASS web security headers");

  // Direct navigation must work after an external redirect or an invitation link.
  // Never send real authorization codes or invitation tokens in a smoke check.
  for (const path of WEB_DEEP_LINKS) {
    const response = await request(fetchImpl, `${webOrigin}${path}`, {}, "Web deep link");
    const type = response.headers.get("content-type") ?? "";
    const html = await response.text();
    if (
      !response.ok ||
      !type.toLowerCase().includes("text/html") ||
      !/<html(?:\s|>)/i.test(html)
    ) {
      throw new Error(`Web staging deep link ${path} did not return an HTML application document`);
    }
    log(`PASS web deep link ${path}`);
  }

  // Unknown paths answer with the application page, so check the content: Android
  // only opens invitation links in the app when this file is served as JSON.
  const linksResponse = await request(
    fetchImpl,
    `${webOrigin}/.well-known/assetlinks.json`,
    {},
    "Android link association",
  );
  if (
    !linksResponse.ok ||
    !(linksResponse.headers.get("content-type") ?? "")
      .toLowerCase()
      .includes("application/json") ||
    !(await linksResponse.text()).includes("com.dconceicao01.spendwise")
  ) {
    throw new Error("Web staging does not serve the Android link association file");
  }
  log("PASS Android link association");

  const healthResponse = await requestHealth(fetchImpl, apiOrigin, log);
  if (
    !healthResponse.ok ||
    !(healthResponse.headers.get("content-type") ?? "")
      .toLowerCase()
      .includes("application/json")
  ) {
    throw new Error("API health endpoint did not return JSON success");
  }
  const health = await healthResponse.json();
  if (health.status !== "UP") {
    throw new Error("API health endpoint reported an unhealthy status");
  }
  log("PASS API liveness");

  const corsResponse = await request(
    fetchImpl,
    `${apiOrigin}/api/v1/health`,
    {
      method: "OPTIONS",
      headers: {
        Origin: webOrigin,
        "Access-Control-Request-Method": "GET",
        "Access-Control-Request-Headers": "authorization,content-type,apikey",
      },
    },
    "API CORS preflight",
  );
  const allowedMethods = new Set(
    (corsResponse.headers.get("access-control-allow-methods") ?? "")
      .split(",")
      .map((method) => method.trim().toUpperCase())
      .filter(Boolean),
  );
  if (
    !corsResponse.ok ||
    corsResponse.headers.get("access-control-allow-origin") !== webOrigin ||
    !allowedMethods.has("GET")
  ) {
    throw new Error("API CORS preflight does not allow the staging web origin");
  }
  assertAllowedHeaders(corsResponse, ["authorization", "content-type", "apikey"]);
  log("PASS API CORS allowlist");

  const protectedResponse = await request(
    fetchImpl,
    `${apiOrigin}/api/v1/budgets`,
    { headers: { Accept: "application/json", Origin: webOrigin } },
    "Protected API route",
  );
  if (protectedResponse.status !== 401) {
    throw new Error("Protected API route must reject unauthenticated requests with 401");
  }
  if (protectedResponse.headers.get("access-control-allow-origin") !== webOrigin) {
    throw new Error("Protected API response is missing the staging CORS origin");
  }
  log("PASS protected API route rejects anonymous requests");
}

async function main() {
  await runStagingSmoke({
    webUrl: process.env.STAGING_WEB_URL,
    apiUrl: process.env.STAGING_API_URL,
  });
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  main().catch((error) => {
    console.error(`Staging smoke checks failed: ${error.message}`);
    process.exitCode = 1;
  });
}
