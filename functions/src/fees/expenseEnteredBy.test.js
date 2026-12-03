// node --test src/fees/expenseEnteredBy.test.js
const test = require("node:test");
const assert = require("node:assert");
const {stampEnteredBy} = require("./expenseEnteredBy");

// A minimal in-memory Firestore: docs by "collection/id", transactions that record updates.
function fakeDb(docs) {
  const updates = [];
  const snap = (path) => ({exists: path in docs, id: path.split("/")[1], data: () => docs[path]});
  const db = {
    updates,
    collection: (c) => ({
      doc: (id) => ({path: `${c}/${id}`}),
      where: (field, op, value) => ({
        limit: () => ({query: {c, field, value}}),
      }),
    }),
    runTransaction: async (fn) => fn({
      get: async (ref) => {
        if (ref.path) return snap(ref.path);
        const {c, field, value} = ref.query;
        const matches = Object.keys(docs).filter((p) => p.startsWith(`${c}/`) && docs[p][field] === value);
        return {docs: matches.map(snap)};
      },
      update: (ref, data) => updates.push({path: ref.path, data}),
    }),
  };
  return db;
}

const STAFF = {
  "staff/asha@school.in": {name: "Asha", email: "asha@school.in"},
  "staff/s_gen1": {name: "Ravi", email: "ravi@school.in"},
  "staff/t1": {name: "Lakshmi"},
};

test("sets only createdByStaffId, from the createdBy email", async () => {
  const db = fakeDb({...STAFF, "expenses/e1": {createdBy: "asha@school.in", amount: 100, source: "office"}});
  assert.equal(await stampEnteredBy(db, "e1"), "set");
  assert.deepStrictEqual(db.updates, [{path: "expenses/e1", data: {createdByStaffId: "asha@school.in"}}]);
});

test("a generated staff id is found by the email field; a code account by its id", async () => {
  const db = fakeDb({...STAFF, "expenses/e2": {createdBy: "ravi@school.in"}, "expenses/e3": {createdBy: "teacher_t1"}});
  await stampEnteredBy(db, "e2");
  await stampEnteredBy(db, "e3");
  assert.deepStrictEqual(db.updates.map((u) => u.data.createdByStaffId), ["s_gen1", "t1"]);
});

test("never overwrites, and leaves unknown enterers unset", async () => {
  const db = fakeDb({
    ...STAFF,
    "expenses/e4": {createdBy: "asha@school.in", createdByStaffId: "s_gen1"},
    "expenses/e5": {createdBy: "stranger@x.in"},
  });
  assert.equal(await stampEnteredBy(db, "e4"), "alreadySet");
  assert.equal(await stampEnteredBy(db, "e5"), "unresolved");
  assert.equal(await stampEnteredBy(db, "missing"), "gone");
  assert.deepStrictEqual(db.updates, []);
});
