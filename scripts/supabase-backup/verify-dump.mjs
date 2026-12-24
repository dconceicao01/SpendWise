import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const DOMAIN_TABLES = ["public.profiles", "public.budgets"];
const AUTH_TABLES = ["auth.users", "auth.identities"];

const qualifiedName = (name) =>
  name
    .split(".")
    .map((part) => `"?${part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"?`)
    .join("\\.");

const createsTable = (text, name) =>
  new RegExp(`^CREATE TABLE\\s+(?:IF NOT EXISTS\\s+)?${qualifiedName(name)}\\s*\\(`, "im").test(text);

const copiesTable = (text, name) =>
  new RegExp(`^COPY\\s+${qualifiedName(name)}\\s*\\(`, "im").test(text);

/** Returns the reasons why this pair of dumps could not be restored; empty when it can. */
export function findDumpProblems(schema, data) {
  const problems = [];
  for (const name of DOMAIN_TABLES) {
    if (!createsTable(schema, name)) problems.push(`schema dump does not create ${name}`);
  }
  for (const name of [...DOMAIN_TABLES, ...AUTH_TABLES]) {
    if (!copiesTable(data, name)) problems.push(`data dump does not include ${name}`);
  }
  // Supabase owns the Auth schema. A dump that recreates it cannot be restored.
  if (/^CREATE TABLE\s+(?:IF NOT EXISTS\s+)?"?auth"?\./im.test(schema)) {
    problems.push("schema dump redefines the Supabase-managed auth schema");
  }
  return problems;
}

async function main() {
  const [schemaPath, dataPath] = process.argv.slice(2);
  if (!schemaPath || !dataPath) {
    process.stderr.write("Expected schema and data dump paths.\n");
    process.exit(2);
  }
  const problems = findDumpProblems(
    await readFile(schemaPath, "utf8"),
    await readFile(dataPath, "utf8"),
  );
  if (problems.length) {
    process.stderr.write(`Backup refused: ${problems.join("; ")}.\n`);
    process.exit(1);
  }
  process.stdout.write("Application schema, application data and Auth data found.\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main();
