import assert from "node:assert/strict";
import { test } from "node:test";
import { toSql } from "./to-sql.mjs";

const now = new Date("2026-12-28T12:00:00Z");
const copy = (id, tables = {}, trips = []) => ({
  format: "spendwise-account-copy",
  version: 1,
  user: { id, email: `${id}@example.com`, fullName: "D'Ávila" },
  tables,
  trips,
});
const member = (id, user_id, role) => ({ id, budget_id: "b", user_id, role, removed_at: null });

test("escapes quotes and skips generated columns", () => {
  const label = { id: "l", name: "Ana's", is_system: false };
  const sql = toSql([copy("ana", { expense_labels: [label] })], now);
  assert.match(sql, /insert into public\.expense_labels \(id, name\)/);
  assert.match(sql, /"Ana''s"/);
  assert.match(sql, /"D''Ávila"/);
});

test("joins shared rows from two copies once", () => {
  const tables = { budget_members: [member("1", "ana", "OWNER"), member("2", "rui", "VIEWER")] };
  const sql = toSql([copy("ana", tables), copy("rui", tables)], now);
  assert.equal(sql.match(/"id":"1"/g).length, 1);
  assert.doesNotMatch(sql, /"user_id":null/);
});

test("ends the membership of someone without a copy", () => {
  const tables = { budget_members: [member("1", "ana", "OWNER"), member("2", "rui", "VIEWER")] };
  const sql = toSql([copy("ana", tables)], now);
  assert.match(sql, /"id":"2","budget_id":"b","user_id":null,"role":"VIEWER","removed_at":"2026/);
});

test("refuses a budget or trip whose owner has no copy", () => {
  const tables = { budget_members: [member("1", "ana", "OWNER"), member("2", "rui", "VIEWER")] };
  assert.throws(() => toSql([copy("rui", tables)], now), /owner of budget b/);
  const trip = {
    id: "t",
    myMemberId: "2",
    members: [
      { id: "1", role: "OWNER", active: true },
      { id: "2", role: "MEMBER", active: true },
    ],
    expenses: [],
    settlements: [],
  };
  assert.throws(() => toSql([copy("rui", {}, [trip])], now), /owner of trip t/);
});

test("refuses other files, tables and column names", () => {
  assert.throws(() => toSql([{ ...copy("ana"), version: 2 }], now), /Not a SpendWise/);
  assert.throws(() => toSql([copy("ana", { secrets: [] })], now), /Unknown table/);
  assert.throws(() => toSql([copy("ana", { budgets: [{ "id); --": 1 }] })], now), /Unexpected/);
});
