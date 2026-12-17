import { createHmac, randomBytes } from "node:crypto";
import assert from "node:assert/strict";

// This test creates and deletes a synthetic user. Never run against hosted projects.
const base = new URL(process.env.SUPABASE_URL ?? "http://invalid");
if (!["127.0.0.1", "localhost"].includes(base.hostname) || base.protocol !== "http:") {
  throw new Error("MFA integration tests require a local Supabase URL");
}
const key = process.env.SUPABASE_PUBLISHABLE_KEY;
const admin = process.env.SPENDWISE_LOCAL_SUPABASE_ADMIN_KEY;
if (!key || !admin) throw new Error("Local Supabase credentials are required");

async function request(path, { method = "GET", token, apiKey = key, body } = {}) {
  const response = await fetch(new URL(path, base), {
    method,
    headers: {
      apikey: apiKey,
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  let data;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  return { status: response.status, ok: response.ok, data };
}

function requireSuccess(result, operation) {
  if (!result.ok) throw new Error(operation + " failed with HTTP " + result.status);
  return result.data;
}

function totp(secret) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const char of secret.toUpperCase().replace(/=+$/, "")) {
    const index = alphabet.indexOf(char);
    if (index < 0) throw new Error("Invalid TOTP secret");
    bits += index.toString(2).padStart(5, "0");
  }
  const bytes = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const digest = createHmac("sha1", bytes).update(counter).digest();
  const offset = digest[digest.length - 1] & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1000000).padStart(6, "0");
}


async function verifySecurityEmails(recipient) {
  const configuredUrl = process.env.SPENDWISE_LOCAL_MAILPIT_URL;
  if (!configuredUrl) return;
  const mailpit = new URL(configuredUrl);
  if (!["127.0.0.1", "localhost"].includes(mailpit.hostname) || mailpit.protocol !== "http:") {
    throw new Error("Mail notification tests require local Mailpit");
  }
  const expected = [
    ["Verification method added", "Foi adicionado um método de verificação"],
    ["Verification method removed", "Foi removido um método de verificação"],
  ];
  for (let attempt = 0; attempt < 30; attempt++) {
    const response = await fetch(new URL("/api/v1/messages?limit=100", mailpit));
    if (!response.ok) throw new Error("Local Mailpit returned HTTP " + response.status);
    const { messages = [] } = await response.json();
    const matches = expected.map(([subject]) => messages.find((message) =>
      message.Subject?.includes(subject) &&
      message.To?.some((address) => address.Address === recipient)
    ));
    if (matches.every(Boolean)) {
      for (let index = 0; index < matches.length; index++) {
        const detail = await fetch(new URL("/api/v1/message/" + matches[index].ID, mailpit));
        if (!detail.ok) throw new Error("Could not read local security notification");
        const message = await detail.json();
        assert.ok((message.HTML ?? "").includes(expected[index][1]), "Security notification template must be used");
      }
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error("MFA enrollment and removal notifications did not reach local Mailpit");
}
const email = "mfa-ci-" + randomBytes(8).toString("hex") + "@example.invalid";
const password = randomBytes(24).toString("base64url") + "Aa1!";
let userId;
let assuredToken;
try {
  const user = requireSuccess(await request("/auth/v1/admin/users", {
    method: "POST", apiKey: admin, token: admin,
    body: { email, password, email_confirm: true },
  }), "Create local user");
  userId = user.id;
  const signIn = async () => requireSuccess(await request("/auth/v1/token?grant_type=password", {
    method: "POST", body: { email, password },
  }), "Sign in");
  const session = await signIn();
  const budget = requireSuccess(await request("/rest/v1/rpc/create_budget", {
    method: "POST", token: session.access_token,
    body: { p_name: "MFA CI", p_budget_type: "PERSONAL", p_currency_code: "EUR" },
  }), "Create budget");
  const budgetId = budget[0].budget_id;
  const enrollment = requireSuccess(await request("/auth/v1/factors", {
    method: "POST", token: session.access_token, body: { factor_type: "totp", friendly_name: "Primary" },
  }), "Enroll TOTP");
  const verify = async (token, factor = enrollment) => {
    const challenge = requireSuccess(await request("/auth/v1/factors/" + factor.id + "/challenge", {
      method: "POST", token, body: {},
    }), "Challenge");
    return requireSuccess(await request("/auth/v1/factors/" + factor.id + "/verify", {
      method: "POST", token, body: { challenge_id: challenge.id, code: totp(factor.totp.secret) },
    }), "Verify TOTP");
  };
  assuredToken = (await verify(session.access_token)).access_token;
  const secondSession = await signIn();
  const readBudget = async (token) => requireSuccess(await request("/rest/v1/budgets?select=id&id=eq." + budgetId, { token }), "Read budget");
  assert.equal((await readBudget(secondSession.access_token)).length, 0, "AAL1 must not read protected data");
  const blocked = await request("/rest/v1/rpc/create_budget", {
    method: "POST", token: secondSession.access_token,
    body: { p_name: "Blocked", p_budget_type: "PERSONAL", p_currency_code: "EUR" },
  });
  assert.equal(blocked.ok, false, "AAL1 must not call privileged RPCs");
  const removal = await request("/auth/v1/factors/" + enrollment.id, {
    method: "DELETE", token: secondSession.access_token,
  });
  assert.equal(removal.ok, false, "AAL1 must not remove a verified factor");
  assuredToken = (await verify(secondSession.access_token)).access_token;
  assert.equal((await readBudget(assuredToken)).length, 1, "AAL2 must read owned data");
  const backup = requireSuccess(await request("/auth/v1/factors", {
    method: "POST", token: assuredToken, body: { factor_type: "totp", friendly_name: "Backup" },
  }), "Enroll backup TOTP");
  assuredToken = (await verify(assuredToken, backup)).access_token;
  requireSuccess(await request("/auth/v1/factors/" + enrollment.id, {
    method: "DELETE", token: assuredToken,
  }), "Remove primary factor");
  const backupSession = await signIn();
  assuredToken = (await verify(backupSession.access_token, backup)).access_token;
  requireSuccess(await request("/auth/v1/factors/" + backup.id, {
    method: "DELETE", token: assuredToken,
  }), "Remove backup factor");
  await verifySecurityEmails(email);
  console.log("Local TOTP enrollment, backup, challenge, RLS, RPC and configured email checks passed.");
} finally {
  if (assuredToken) {
    await request("/rest/v1/rpc/request_account_deletion", {
      method: "POST", token: assuredToken, body: { p_owner_transfers: [] },
    }).catch(() => undefined);
  }
  if (userId) {
    const deleted = await request("/auth/v1/admin/users/" + userId, {
      method: "DELETE", apiKey: admin, token: admin,
    });
    if (!deleted.ok) throw new Error("Local test user cleanup failed with HTTP " + deleted.status);
  }
}
