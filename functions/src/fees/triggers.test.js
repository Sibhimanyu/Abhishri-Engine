// node --test src/fees/triggers.test.js
// Characterization of the dues engine (reconcileStudent) and the wallet resync: what
// they store today, per fixture. These pin behaviour; they do not judge it.
const test = require("node:test");
const assert = require("node:assert");
const {reconcileStudent, resyncWalletBalance} = require("./triggers");
const {fakeFirestore} = require("./fakeFirestore.test-helper");
const SERVER = require("../shared/fixtures/feeStanding.server.golden.json");

const fixtures = () => import("../shared/fixtures/feeStanding.mjs");

function seed(fx) {
  const docs = {
    "students/s1": {...fx.student},
    "students/s1/fee_ledger/plan_details": JSON.parse(JSON.stringify(fx.plan)),
  };
  fx.transactions.forEach((t) => {
    docs[`students/s1/transactions/${t.id}`] = {...t};
  });
  return fakeFirestore(docs);
}

const strip = (d) => {
  if (!d) return null;
  const {updatedAt, lastCalculated, ...rest} = d; // eslint-disable-line no-unused-vars
  return rest;
};

test("reconcileStudent stores today's figures for every fixture", async () => {
  const {FIXTURES, NOW} = await fixtures();
  for (const [name, fx] of Object.entries(FIXTURES)) {
    const db = seed(fx);
    await reconcileStudent("s1", db, NOW);
    const plan = db.writes.find((w) => w.path === "students/s1/fee_ledger/plan_details");
    const student = db.writes.find((w) => w.path === "students/s1");
    assert.deepStrictEqual(strip(plan && plan.data), SERVER[name].plan, `${name} plan_details`);
    assert.deepStrictEqual(strip(student && student.data.financialSummary), SERVER[name].summary, `${name} financialSummary`);
    assert.deepStrictEqual(Object.keys(student.data), ["financialSummary"], `${name} touches only financialSummary`);
  }
});

test("reconcileStudent: a voided concession stores exactly what no concession would", async () => {
  const { FIXTURES, NOW } = await fixtures();
  const stored = async (fx) => {
    const db = seed(fx);
    await reconcileStudent("s1", db, NOW);
    return db.writes.map((w) => ({ path: w.path, data: w.path === "students/s1" ? strip(w.data.financialSummary) : strip(w.data) }));
  };
  assert.deepStrictEqual(await stored(FIXTURES.voidedConcession), await stored(FIXTURES.partPayment));
});

test("reconcileStudent writes nothing when the stored figures are already current", async () => {
  const {FIXTURES, NOW} = await fixtures();
  for (const [name, fx] of Object.entries(FIXTURES)) {
    const db = seed(fx);
    await reconcileStudent("s1", db, NOW);
    const first = db.writes.length;
    await reconcileStudent("s1", db, NOW);
    assert.strictEqual(db.writes.length, first, `${name} wrote again`);
  }
});

test("reconcileStudent: no plan document means 'unconfigured' and no plan write", async () => {
  const {NOW} = await fixtures();
  const db = fakeFirestore({
    "students/s1": {name: "No plan doc"},
    "students/s1/transactions/p1": {amount: 1500, type: "incoming"},
  });
  await reconcileStudent("s1", db, NOW);
  assert.strictEqual(db.writes.length, 1);
  assert.deepStrictEqual(strip(db.writes[0].data.financialSummary), {
    status: "unconfigured", enrollmentStatus: "active", installmentsBilled: 4,
    dueNow: 0, aheadBy: 1500, totalPaid: 1500, totalDiscounted: 0,
    annualRemaining: 0, annualNetFee: 0, expectedToDate: 0,
  });
});

test("reconcileStudent: a deleted student gets no financialSummary write", async () => {
  const {FIXTURES, NOW} = await fixtures();
  const fx = FIXTURES.partPayment;
  const db = seed(fx);
  db.store.delete("students/s1");
  await reconcileStudent("s1", db, NOW);
  assert.deepStrictEqual(db.writes.map((w) => w.path), ["students/s1/fee_ledger/plan_details"]);
});

test("resyncWalletBalance: funding credits, every other type debits, by staffId only", async () => {
  const db = fakeFirestore({
    "staff/st1": {name: "A", email: "a@x.in", walletBalance: 999},
    "expenses/e1": {source: "staff_wallet", staffId: "st1", type: "funding", amount: 2000},
    "expenses/e2": {source: "staff_wallet", staffId: "st1", type: "expense", amount: 300},
    "expenses/e3": {source: "staff_wallet", staffId: "st1", type: "spend", amount: 50},
    "expenses/e4": {source: "staff_wallet", staffId: "st1", type: "funding"},
    // Same email, old staffId: not counted.
    "expenses/e5": {source: "staff_wallet", staffId: "old", staffEmail: "a@x.in", type: "expense", amount: 700},
    // Not a wallet row.
    "expenses/e6": {source: "office", staffId: "st1", type: "spend", amount: 10000},
  });
  await resyncWalletBalance(db, "st1");
  assert.strictEqual(db.writes.length, 1);
  assert.strictEqual(db.writes[0].data.walletBalance, 1650);

  await resyncWalletBalance(db, "st1");
  assert.strictEqual(db.writes.length, 1, "no write when unchanged");
});
