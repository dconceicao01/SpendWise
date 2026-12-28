import assert from "node:assert/strict";
import test from "node:test";
import { assessBackupAge, findLatestBackup } from "./backup-freshness.mjs";

const now = Date.parse("2026-12-16T12:00:00Z");
test("checks freshness and warns before the 24 hour limit", () => {
  assert.deepEqual(assessBackupAge("2026-12-15T16:00:00Z", now), { ageHours: 20, warning: true });
  assert.equal(assessBackupAge("2026-12-16T11:00:00Z", now).warning, false);
  assert.throws(() => assessBackupAge("2026-12-15T11:59:00Z", now), /older than 24/);
  assert.throws(() => assessBackupAge("invalid", now), /invalid/);
  assert.throws(() => assessBackupAge("2026-12-16T13:00:00Z", now), /invalid/);
});

test("ignores successful workflows with skipped uploads", async () => {
  const fetchImpl = async (url) => {
    if (url.includes("/workflows/")) return Response.json({ workflow_runs: [
      { id: 2, conclusion: "success" }, { id: 1, conclusion: "success" },
    ] });
    if (url.includes("/runs/2/")) return Response.json({ jobs: [{ conclusion: "skipped" }] });
    return Response.json({ jobs: [{ conclusion: "success", steps: [{
      name: "Upload encrypted archive to EU R2", conclusion: "success", completed_at: "2026-12-16T10:00:00Z",
    }] }] });
  };
  assert.deepEqual(await findLatestBackup({ repository: "owner/repo", token: "test", fetchImpl }), {
    completedAt: "2026-12-16T10:00:00Z", runId: 1,
  });
});

test("fails closed when no upload is available or GitHub rejects the request", async () => {
  await assert.rejects(findLatestBackup({ repository: "owner/repo", token: "test",
    fetchImpl: async () => Response.json({ workflow_runs: [] }) }), /No successful/);
  await assert.rejects(findLatestBackup({ repository: "owner/repo", token: "test",
    fetchImpl: async () => new Response(null, { status: 403 }) }), /HTTP 403/);
});
