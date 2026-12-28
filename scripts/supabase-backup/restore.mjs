// Restores a SpendWise backup into an empty, isolated Supabase database and compares the result
// with what was saved in the backup.
//
//   RESTORE_DB_URL=... node scripts/supabase-backup/restore.mjs <backup> [--identity key.txt] [--activate-jobs]
//
// <backup> is an encrypted .tar.gz.age archive, or a directory with its extracted files.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { findDumpProblems } from "./verify-dump.mjs";

const here = dirname(fileURLToPath(import.meta.url));
export const BACKUP_FILES = [
  "roles.sql",
  "schema.sql",
  "data.sql",
  "cron.sql",
  "inventory.txt",
  "manifest.json",
];
const ARCHIVE_FILES = [...BACKUP_FILES, "SHA256SUMS"];

/** Counts the rows of each table in a pg_dump file that uses COPY. */
export function countCopiedRows(data) {
  const counts = new Map();
  let table;
  for (const line of data.split("\n")) {
    if (table === undefined) {
      const match = /^COPY ("?[\w]+"?\."?[\w]+"?) \(.*\) FROM stdin;$/.exec(line);
      if (match) {
        table = match[1].replaceAll('"', "");
        counts.set(table, 0);
      }
    } else if (line === "\\.") {
      table = undefined;
    } else {
      counts.set(table, counts.get(table) + 1);
    }
  }
  if (table !== undefined) throw new Error(`Data dump is truncated inside ${table}`);
  return counts;
}

export function parseChecksums(text) {
  return new Map(
    text
      .trim()
      .split("\n")
      .map((line) => {
        const match = /^([a-f0-9]{64}) [ *](\S+)$/.exec(line);
        if (!match) throw new Error("SHA256SUMS has an unexpected format");
        return [match[2], match[1]];
      }),
  );
}

/** Lists lines that exist on only one side. */
export function compareInventory(expected, actual) {
  const lines = (text) => new Set(text.split("\n").filter(Boolean));
  const before = lines(expected);
  const after = lines(actual);
  return [
    ...[...before].filter((line) => !after.has(line)).map((line) => `missing: ${line}`),
    ...[...after].filter((line) => !before.has(line)).map((line) => `unexpected: ${line}`),
  ];
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    ...options,
  });
  if (result.error) throw new Error(`Could not run ${command}: ${result.error.code}`);
  if (result.status !== 0) {
    // Only the message: psql's DETAIL and CONTEXT lines can contain row data.
    const reason = result.stderr.split("\n").find((line) => /error|fatal/i.test(line)) ?? "";
    throw new Error(`${command} failed. ${reason}`.trim());
  }
  return result.stdout;
}

const psql = (url, args) =>
  run("psql", [
    "--no-psqlrc",
    "--quiet",
    "--tuples-only",
    "--no-align",
    "--variable",
    "ON_ERROR_STOP=1",
    ...args,
    "--dbname",
    url,
  ]);

function extract(archive, identity, directory) {
  const tarball = join(directory, "backup.tar.gz");
  run("age", ["--decrypt", "--identity", identity, "--output", tarball, archive], {
    stdio: ["inherit", "ignore", "pipe"],
  });
  const names = run("tar", ["-tzf", "backup.tar.gz"], { cwd: directory }).trim().split(/\r?\n/);
  if (names.slice().sort().join() !== ARCHIVE_FILES.slice().sort().join()) {
    throw new Error("Archive does not contain exactly the expected files");
  }
  run("tar", ["-xzf", "backup.tar.gz"], { cwd: directory });
}

async function verifyFiles(directory) {
  const checksums = parseChecksums(await readFile(join(directory, "SHA256SUMS"), "utf8"));
  for (const name of BACKUP_FILES) {
    const digest = createHash("sha256").update(await readFile(join(directory, name))).digest("hex");
    if (checksums.get(name) !== digest) throw new Error(`Checksum mismatch: ${name}`);
  }
}

async function restore(directory, url, activateJobs) {
  const file = (name) => join(directory, name);
  await verifyFiles(directory);
  const data = await readFile(file("data.sql"), "utf8");
  const problems = findDumpProblems(await readFile(file("schema.sql"), "utf8"), data);
  if (problems.length) throw new Error(problems.join("; "));
  const expectedRows = countCopiedRows(data);
  console.log("Backup files are complete and match their checksums.");

  const existing = psql(url, [
    "--command",
    `select (select count(*) from auth.users)
       + (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
          where n.nspname in ('public', 'private') and c.relkind in ('r', 'p'))`,
  ]).trim();
  if (existing !== "0") {
    throw new Error("The destination is not empty. Restore only into a new, isolated Supabase database");
  }

  psql(url, [
    "--single-transaction",
    "--file", join(here, "privileges.sql"),
    "--file", file("roles.sql"),
    "--file", file("schema.sql"),
    "--command", "set session_replication_role = replica",
    "--file", file("data.sql"),
    "--command", "set session_replication_role = origin",
    "--file", file("cron.sql"),
    // In the same transaction, so that no job can start during a rehearsal.
    ...(activateJobs
      ? []
      : ["--command", "select cron.alter_job(jobid, active := false) from cron.job"]),
  ]);
  console.log("Restore finished in one transaction.");

  const failures = compareInventory(
    await readFile(file("inventory.txt"), "utf8"),
    psql(url, ["--file", join(here, "inventory.sql")]),
  );
  const tables = [...expectedRows.keys()];
  const actualRows = new Map(
    psql(url, [
      "--command",
      tables.map((name) => `select '${name}', count(*) from ${name}`).join(" union all "),
    ])
      .trim()
      .split("\n")
      .map((line) => line.split("|")),
  );
  for (const [name, count] of expectedRows) {
    if (Number(actualRows.get(name)) !== count) {
      failures.push(`row count: ${name} has ${actualRows.get(name)}, expected ${count}`);
    }
  }
  if (failures.length) {
    throw new Error(`The restored database differs from the backup:\n${failures.join("\n")}`);
  }
  const total = [...expectedRows.values()].reduce((sum, count) => sum + count, 0);
  console.log(`Verified ${tables.length} tables, ${total} rows, objects, grants and scheduled jobs.`);
  console.log(`Scheduled jobs are ${activateJobs ? "as saved in the backup" : "inactive"}.`);
}

async function main() {
  const args = process.argv.slice(2);
  const activateJobs = args.includes("--activate-jobs");
  const identityAt = args.indexOf("--identity");
  const identity = identityAt >= 0 ? args[identityAt + 1] : undefined;
  const [source] = args.filter(
    (arg, index) => !arg.startsWith("--") && (identityAt < 0 || index !== identityAt + 1),
  );
  const url = process.env.RESTORE_DB_URL;
  if (!source || !url) {
    throw new Error("Expected a backup path and the RESTORE_DB_URL environment variable");
  }
  const started = Date.now();
  if ((await stat(source)).isDirectory()) {
    await restore(resolve(source), url, activateJobs);
  } else {
    if (!identity) throw new Error("An encrypted archive needs --identity <age key file>");
    const directory = await mkdtemp(join(tmpdir(), "spendwise-restore-"));
    try {
      extract(resolve(source), resolve(identity), directory);
      await restore(directory, url, activateJobs);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }
  console.log(`Duration: ${((Date.now() - started) / 1000).toFixed(0)} s.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}
