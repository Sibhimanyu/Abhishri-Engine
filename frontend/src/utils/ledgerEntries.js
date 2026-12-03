/**
 * What each change to a student's fee ledger writes, as plain lists of operations:
 *   { op: 'set', as?, id?, data }   create a document (`id` absent: a new auto id,
 *                                   reported back by the writer under `as`)
 *   { op: 'update', id, data }
 *   { op: 'delete', id }
 * Pure: no Firestore here, so every field is tested. `serverTime` is whatever the writer
 * uses for a server timestamp; `now` is the caller's clock. writeLedgerEntries
 * (ledgerWriter.js) commits a list as one batch.
 *
 * The ledger is append-only (firestore.rules): a posted row only ever has isVoided
 * flipped. A void posts a reversal; a correction posts a reversal plus a replacement.
 * Rules require a reversal to be in the same batch as flipping its original, and refuse
 * any row whose periodKey is a closed accounting period.
 */
import { buildPaymentAuditFields } from './paymentFields';

const fullName = (s) => s.name || `${s.firstName || ''} ${s.lastName || ''}`.trim() || 'Unknown';

/**
 * Void a payment or concession. The reversal records the original's periodKey and
 * receivedAt, and when it was recorded, exactly as a correction's reversal does
 * (decision 11, 2026-11-30): so a void lands in the original's accounting period, and
 * a closed period refuses it, the same as a correction.
 */
export function voidEntries({ tx, reason, student, studentId, by, serverTime }) {
  const breakdown = {};
  if (tx.breakdown) {
    Object.entries(tx.breakdown).forEach(([k, v]) => {
      breakdown[k] = -Math.abs(v);
    });
  }
  return [
    {
      op: 'set', as: 'reversal', data: {
        studentId,
        studentName: fullName(student),
        amount: -Math.abs(tx.amount),
        method: tx.method,
        description: `VOID: ${tx.description || 'Fee Payment'} (${reason || 'No reason provided'})`,
        category: tx.category || 'General Fees',
        type: 'void',
        breakdown,
        breakdownNames: tx.breakdownNames || {},
        voidRefId: tx.id,
        timestamp: serverTime,
        addedBy: by || 'Unknown',
        periodKey: tx.periodKey ?? null,
        receivedAt: tx.receivedAt ?? tx.timestamp ?? null,
        recordedAt: serverTime,
      },
    },
    { op: 'update', id: tx.id, data: { isVoided: true } },
  ];
}

/**
 * Correct a posted payment or concession: flag the original voided, reverse it, and
 * post the corrected values as a new row whose id is its idempotency key. The screen
 * still presents this to staff as a single "edit".
 *
 * `corrected` is { amount, method, description, timestamp, breakdown, breakdownNames,
 * externalRef }; a timestamp that is not a Date (a server timestamp) dates the
 * replacement's receivedAt `now`.
 */
export function correctionEntries({ original, originalId, corrected, student, studentId, by, serverTime, now, replacementId }) {
  const studentName = student?.name || original?.studentName || 'Unknown';
  const { externalRef, ...fields } = corrected;
  const receivedAt = corrected.timestamp instanceof Date ? corrected.timestamp : now;
  return [
    { op: 'update', id: originalId, data: { isVoided: true } },
    {
      op: 'set', as: 'reversal', data: {
        studentId,
        studentName,
        amount: -(Number(original?.amount) || 0),
        method: original?.method || 'Cash',
        description: `CORRECTION: superseded by a revised entry`,
        category: original?.category || 'General Fees',
        type: 'void',
        breakdown: Object.fromEntries(Object.entries(original?.breakdown || {}).map(([k, v]) => [k, -Math.abs(Number(v) || 0)])),
        breakdownNames: original?.breakdownNames || {},
        voidRefId: originalId,
        correctionOf: originalId,
        timestamp: original?.timestamp ?? serverTime,
        receivedAt: original?.receivedAt ?? original?.timestamp ?? null,
        periodKey: original?.periodKey ?? null,
        recordedAt: serverTime,
        addedBy: by || 'Unknown',
        schemaVersion: 2,
      },
    },
    {
      op: 'set', id: replacementId, as: 'replacement', data: {
        ...fields,
        studentId,
        studentName,
        category: original?.category || 'General Fees',
        type: original?.type === 'discount' ? 'discount' : 'incoming',
        addedBy: by || 'Unknown',
        recordedAt: serverTime,
        supersedes: originalId,
        ...buildPaymentAuditFields({
          receivedAt,
          method: corrected.method,
          externalRef: externalRef ?? original?.externalRef,
          idempotencyKey: replacementId,
        }),
      },
    },
  ];
}

/**
 * Grant a concession (stored as type 'discount', category 'Discount'). `date` is the
 * form's optional 'YYYY-MM-DD'; `timestamp` the value the caller dates it with.
 */
export function concessionEntries({ amount, description, date, timestamp, now, breakdown, breakdownNames, student, studentId, by }) {
  return [{
    op: 'set', as: 'concession', data: {
      amount,
      method: 'Concession',
      description: description || 'Fee Concession / Discount',
      date: date ? new Date(date).toISOString() : now.toISOString(),
      timestamp,
      category: 'Discount',
      type: 'discount',
      addedBy: by || 'Unknown',
      breakdown,
      breakdownNames,
      studentId,
      studentName: student.name,
    },
  }];
}

/** Admin delete of a record, with the reversals that point at it. */
export function deleteEntries({ txId, linkedVoidIds = [] }) {
  return [{ op: 'delete', id: txId }, ...linkedVoidIds.map(id => ({ op: 'delete', id }))];
}

/** Admin removal of a reversal; `restoreId` makes its original live again. */
export function removeVoidEntries({ voidId, restoreId }) {
  const ops = [{ op: 'delete', id: voidId }];
  if (restoreId) ops.push({ op: 'update', id: restoreId, data: { isVoided: false } });
  return ops;
}
