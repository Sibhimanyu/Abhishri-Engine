/**
 * Commits a list of ledger operations (see ledgerEntries.js) to one student's
 * transactions as a single batch. Returns the ids of new documents by their `as` name,
 * e.g. { reversal: 'abc', replacement: 'r-1' }.
 */
import { collection, doc, writeBatch, serverTimestamp } from 'firebase/firestore';
import { firestore } from '../firebase';

export { serverTimestamp };

export async function writeLedgerEntries(studentId, ops) {
  const transactions = collection(firestore, 'students', studentId, 'transactions');
  const batch = writeBatch(firestore);
  const ids = {};
  ops.forEach(({ op, id, as, data }) => {
    const ref = id ? doc(transactions, id) : doc(transactions);
    if (as) ids[as] = ref.id;
    if (op === 'set') batch.set(ref, data);
    else if (op === 'update') batch.update(ref, data);
    else if (op === 'delete') batch.delete(ref);
    else throw new Error(`Unknown ledger operation "${op}"`);
  });
  await batch.commit();
  return ids;
}
