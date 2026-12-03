// One-off: store createdByStaffId (the staff record of who entered it) on expenses written
// before it existed. Who that is comes from src/shared/expenseOwner.mjs backfillPlan, the rule
// the stampExpenseEnteredBy trigger uses for new rows.
//
// Run from functions/:
//   node scripts/backfill-entered-by.mjs           dry run (default): prints the plan, writes nothing
//   node scripts/backfill-entered-by.mjs --apply   writes the plan in ONE atomic batch
//
// Credentials: ../serviceAccountKey.json when present, else Application Default Credentials.
// --apply sets createdByStaffId and nothing else, each write guarded by the row's updateTime as
// read, so if any row changed since the read the whole batch fails and nothing is written
// (run it again). Rows whose enterer can't be told for sure are listed and left alone.
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { backfillPlan } from '../src/shared/expenseOwner.mjs';

const require = createRequire(import.meta.url);
const admin = require('firebase-admin');

const BATCH_LIMIT = 500; // Firestore's limit on writes in one batch.

function init() {
  if (admin.apps.length) return;
  const keyPath = join(dirname(fileURLToPath(import.meta.url)), '..', 'serviceAccountKey.json');
  admin.initializeApp(existsSync(keyPath)
    ? { credential: admin.credential.cert(require(keyPath)) }
    : { credential: admin.credential.applicationDefault() });
}

async function main() {
  const apply = process.argv.includes('--apply');
  init();
  const db = admin.firestore();
  const [expenseSnap, staffSnap] = await Promise.all([db.collection('expenses').get(), db.collection('staff').get()]);
  const staffById = Object.fromEntries(staffSnap.docs.map((d) => [d.id, d.data()]));
  const docsById = new Map(expenseSnap.docs.map((d) => [d.id, d]));
  const plan = backfillPlan(expenseSnap.docs.map((d) => ({ id: d.id, ...d.data() })), staffById);

  console.log(`${expenseSnap.size} expenses, ${staffSnap.size} staff records.`);
  console.log(`Already have createdByStaffId: ${plan.alreadySet}. To set: ${plan.writes.length}. Left alone: ${plan.skipped.length}.\n`);

  const groups = new Map();
  plan.writes.forEach((w) => {
    const key = `${w.createdBy.trim().toLowerCase()} -> ${w.createdByStaffId}`;
    groups.set(key, (groups.get(key) || 0) + 1);
  });
  console.log('Entered by (createdBy -> createdByStaffId): rows');
  [...groups.entries()].sort().forEach(([key, n]) => console.log(`  ${key}: ${n}`));

  if (plan.skipped.length) {
    console.log('\nLeft alone (no single staff record):');
    plan.skipped.forEach((s) => console.log(`  ${s.id}  createdBy "${s.createdBy}"  ${s.reason}${s.candidates.length ? ` (${s.candidates.join(', ')})` : ''}`));
  }

  if (!apply) {
    console.log('\nDry run: nothing written. Run with --apply to write.');
    return;
  }
  if (!plan.writes.length) {
    console.log('\nNothing to write.');
    return;
  }
  if (plan.writes.length > BATCH_LIMIT) {
    throw new Error(`${plan.writes.length} writes is over the ${BATCH_LIMIT} a single batch can hold; nothing written.`);
  }
  const batch = db.batch();
  plan.writes.forEach((w) => {
    const doc = docsById.get(w.id);
    batch.update(doc.ref, { createdByStaffId: w.createdByStaffId }, { lastUpdateTime: doc.updateTime });
  });
  await batch.commit();
  console.log(`\nWrote createdByStaffId on ${plan.writes.length} expenses in one batch.`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
