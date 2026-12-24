import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const HOUR = 60 * 60 * 1000;
const UPLOAD_STEP = "Upload encrypted archive to EU R2";

export function assessBackupAge(completedAt, now = Date.now()) {
  const timestamp = Date.parse(completedAt);
  if (!Number.isFinite(timestamp) || timestamp > now + 5 * 60 * 1000) {
    throw new Error("Backup completion time is invalid");
  }
  const ageHours = Math.max(0, now - timestamp) / HOUR;
  if (ageHours > 24) throw new Error("Last verified backup is older than 24 hours");
  return { ageHours, warning: ageHours >= 20 };
}

export async function findLatestBackup({ repository, token, fetchImpl = globalThis.fetch }) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository ?? "") || !token) {
    throw new Error("GitHub repository and token are required");
  }
  const headers = {
    Accept: "application/vnd.github+json",
    Authorization: "Bearer " + token,
    "X-GitHub-Api-Version": "2022-11-28",
  };
  async function get(path) {
    let response;
    try {
      response = await fetchImpl("https://api.github.com/repos/" + repository + path, {
        headers,
        signal: AbortSignal.timeout(15000),
        redirect: "error",
      });
    } catch {
      throw new Error("Unable to query GitHub Actions backup history");
    }
    if (!response.ok) throw new Error("GitHub Actions backup history returned HTTP " + response.status);
    return response.json();
  }

  // A skipped backup job can leave a workflow run marked successful.
  // Require the upload step itself to have succeeded.
  for (let page = 1; page <= 3; page++) {
    const runs = await get("/actions/workflows/supabase-backup.yml/runs?status=completed&per_page=100&branch=main&page=" + page);
    for (const run of runs.workflow_runs ?? []) {
      if (run.conclusion !== "success") continue;
      const result = await get("/actions/runs/" + run.id + "/jobs?per_page=100");
      for (const job of result.jobs ?? []) {
        if (job.conclusion !== "success") continue;
        const upload = (job.steps ?? []).find((step) =>
          step.name === UPLOAD_STEP && step.conclusion === "success" && step.completed_at
        );
        if (upload) return { completedAt: upload.completed_at, runId: run.id };
      }
    }
    if ((runs.workflow_runs ?? []).length < 100) break;
  }
  throw new Error("No successful encrypted backup upload was found");
}

async function main() {
  const backup = await findLatestBackup({
    repository: process.env.GITHUB_REPOSITORY,
    token: process.env.GITHUB_TOKEN,
  });
  const result = assessBackupAge(backup.completedAt);
  const message = "Last verified upload is " + result.ageHours.toFixed(1) + " hours old (run " + backup.runId + ")";
  console.log((result.warning ? "::warning::" : "") + message);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error("::error::" + error.message);
    process.exitCode = 1;
  });
}
