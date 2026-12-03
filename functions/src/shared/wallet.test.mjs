// node --test src/shared/wallet.test.mjs
import test from "node:test";
import assert from "node:assert";
import { walletRows, walletTotals } from "./wallet.mjs";

const rows = [
  { id: "f1", source: "staff_wallet", staffId: "st1", staffEmail: "a@x.in", type: "funding", amount: 2000 },
  { id: "x1", source: "staff_wallet", staffId: "st1", staffEmail: "a@x.in", type: "expense", amount: 300 },
  { id: "s1", source: "staff_wallet", staffId: "st1", type: "spend", amount: 50 },
  { id: "f2", source: "staff_wallet", staffId: "st1", type: "funding" },
  // Same email, the staffId of a deleted record: not this wallet (decision 20).
  { id: "o1", source: "staff_wallet", staffId: "gone", staffEmail: "a@x.in", type: "expense", amount: 700 },
  // Office spend by the same person: not a wallet row.
  { id: "e1", source: "office", staffId: "st1", staffEmail: "a@x.in", type: "spend", amount: 10000 },
  { id: "b1", source: "staff_wallet", staffId: "st2", type: "funding", amount: 99 },
];

test("funding credits, every other type debits, counted by staffId only", () => {
  assert.deepStrictEqual(walletTotals(rows, { staffId: "st1" }), { credits: 2000, debits: 350, balance: 1650 });
  assert.deepStrictEqual(walletTotals(rows, { staffId: "st2" }), { credits: 99, debits: 0, balance: 99 });
});

test("the rows behind a balance are the same rows a statement lists", () => {
  assert.deepStrictEqual(walletRows(rows, { staffId: "st1" }).map((r) => r.id), ["f1", "x1", "s1", "f2"]);
});

test("no staffId (no staff record) means an empty wallet, never every unlinked row", () => {
  const unlinked = [{ source: "staff_wallet", type: "expense", amount: 5 }];
  assert.deepStrictEqual(walletTotals(unlinked, { staffId: null }), { credits: 0, debits: 0, balance: 0 });
  assert.deepStrictEqual(walletTotals(unlinked, {}), { credits: 0, debits: 0, balance: 0 });
  assert.deepStrictEqual(walletTotals(undefined, { staffId: "st1" }), { credits: 0, debits: 0, balance: 0 });
});
