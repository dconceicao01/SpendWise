import assert from "node:assert/strict";
import test from "node:test";
import { compareInventory, countCopiedRows, parseChecksums } from "./restore.mjs";
import { findDumpProblems } from "./verify-dump.mjs";

const schema = `CREATE TABLE IF NOT EXISTS "public"."profiles" (
CREATE TABLE IF NOT EXISTS "public"."budgets" (`;
const copy = (name, ...rows) =>
  [`COPY ${name} ("id") FROM stdin;`, ...rows, "\\.", ""].join("\n");
const data = [
  copy('"auth"."users"', "a", "b"),
  copy('"auth"."identities"', "a"),
  copy('"public"."profiles"'),
  copy('"public"."budgets"', "COPY not a header"),
].join("\n");

test("accepts a dump with the application schema and Auth data", () => {
  assert.deepEqual(findDumpProblems(schema, data), []);
});

test("refuses dumps that miss Auth data or redefine the Auth schema", () => {
  assert.match(findDumpProblems(schema, copy('"public"."profiles"')).join(), /auth\.users/);
  assert.match(findDumpProblems("", data).join(), /does not create public\.budgets/);
  const redefined = `${schema}\nCREATE TABLE IF NOT EXISTS "auth"."users" (`;
  assert.match(findDumpProblems(redefined, data).join(), /Supabase-managed auth schema/);
});

test("counts copied rows and detects a truncated dump", () => {
  assert.deepEqual(Object.fromEntries(countCopiedRows(data)), {
    "auth.users": 2,
    "auth.identities": 1,
    "public.profiles": 0,
    "public.budgets": 1,
  });
  assert.throws(() => countCopiedRows('COPY "auth"."users" ("id") FROM stdin;\na'), /truncated/);
});

test("reports lost objects and broader grants", () => {
  assert.deepEqual(compareInventory("a\nb\n", "a\nb\n"), []);
  assert.deepEqual(compareInventory("a\nb", "a\nc"), ["missing: b", "unexpected: c"]);
});

test("rejects malformed checksum files", () => {
  assert.equal(parseChecksums(`${"a".repeat(64)}  data.sql\n`).get("data.sql"), "a".repeat(64));
  assert.throws(() => parseChecksums("nope"), /unexpected format/);
});
