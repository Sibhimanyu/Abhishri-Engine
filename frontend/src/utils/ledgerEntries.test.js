import { describe, it, expect } from 'vitest';
import { voidEntries, correctionEntries, concessionEntries, deleteEntries, removeVoidEntries } from './ledgerEntries';

/**
 * The ledger screen's writes, as pure lists of operations. The expected documents are
 * the field sets StudentLedgerView wrote inline before these builders existed; the one
 * deliberate addition is periodKey/receivedAt/recordedAt on a plain void (decision 11),
 * copied the way a correction's reversal has always done it.
 */
const SERVER_TIME = { serverTime: true };
const NOW = new Date('2026-09-21T04:30:00.000Z');
const TS = { seconds: 1, nanoseconds: 0 }; // a stored Firestore timestamp
const student = { name: 'Asha' };

const payment = {
  id: 'p1', amount: 1500, method: 'GPay/UPI', description: 'Fee Payment', category: 'General Fees', type: 'incoming',
  breakdown: { '2026-tui-June': 1000, '2026-tui-July': 500 }, breakdownNames: { '2026-tui-June': 'Tuition', '2026-tui-July': 'Tuition' },
  timestamp: TS, receivedAt: TS, periodKey: '2026-09', externalRef: 'UTR1', studentName: 'Asha',
};

describe('voidEntries', () => {
  it("writes today's reversal plus periodKey, receivedAt and recordedAt, and flags the original", () => {
    const ops = voidEntries({ tx: payment, reason: 'Entered twice', student, studentId: 's1', by: 'a@x.in', serverTime: SERVER_TIME });
    expect(ops).toEqual([
      {
        op: 'set', as: 'reversal', data: {
          studentId: 's1',
          studentName: 'Asha',
          amount: -1500,
          method: 'GPay/UPI',
          description: 'VOID: Fee Payment (Entered twice)',
          category: 'General Fees',
          type: 'void',
          breakdown: { '2026-tui-June': -1000, '2026-tui-July': -500 },
          breakdownNames: payment.breakdownNames,
          voidRefId: 'p1',
          timestamp: SERVER_TIME,
          addedBy: 'a@x.in',
          // New (decision 11), exactly as a correction reversal records them:
          periodKey: '2026-09',
          receivedAt: TS,
          recordedAt: SERVER_TIME,
        },
      },
      { op: 'update', id: 'p1', data: { isVoided: true } },
    ]);
  });

  it('falls back like it always has for old rows, and records null period/received dates when absent', () => {
    const old = { id: 'o1', amount: 700, method: 'Concession', category: 'Discount', timestamp: TS };
    const [{ data }] = voidEntries({ tx: old, reason: '', student: { firstName: 'Ravi', lastName: 'K' }, studentId: 's1', serverTime: SERVER_TIME });
    expect(data).toMatchObject({
      studentName: 'Ravi K', amount: -700, description: 'VOID: Fee Payment (No reason provided)',
      category: 'Discount', breakdown: {}, breakdownNames: {}, addedBy: 'Unknown',
      periodKey: null, receivedAt: TS,
    });
    const [{ data: bare }] = voidEntries({ tx: { id: 'b', amount: 5 }, reason: 'x', student: {}, studentId: 's1', serverTime: SERVER_TIME });
    expect(bare).toMatchObject({ studentName: 'Unknown', category: 'General Fees', periodKey: null, receivedAt: null, method: undefined });
  });
});

describe('correctionEntries', () => {
  it("flags the original, reverses it and posts the replacement, as today", () => {
    const corrected = new Date(2026, 8, 20, 11, 15);
    const ops = correctionEntries({
      original: payment, originalId: 'p1', student, studentId: 's1', by: 'a@x.in', serverTime: SERVER_TIME, now: NOW,
      replacementId: 'r-123',
      corrected: {
        amount: 1200, method: 'Cash', description: 'Fixed', timestamp: corrected,
        breakdown: { '2026-tui-June': 1000, '2026-tui-July': 200 }, breakdownNames: { '2026-tui-June': 'Tuition', '2026-tui-July': 'Tuition' },
        externalRef: undefined,
      },
    });
    expect(ops).toEqual([
      { op: 'update', id: 'p1', data: { isVoided: true } },
      {
        op: 'set', as: 'reversal', data: {
          studentId: 's1', studentName: 'Asha', amount: -1500, method: 'GPay/UPI',
          description: 'CORRECTION: superseded by a revised entry', category: 'General Fees', type: 'void',
          breakdown: { '2026-tui-June': -1000, '2026-tui-July': -500 }, breakdownNames: payment.breakdownNames,
          voidRefId: 'p1', correctionOf: 'p1', timestamp: TS, receivedAt: TS, periodKey: '2026-09',
          recordedAt: SERVER_TIME, addedBy: 'a@x.in', schemaVersion: 2,
        },
      },
      {
        op: 'set', id: 'r-123', as: 'replacement', data: {
          amount: 1200, method: 'Cash', description: 'Fixed',
          breakdown: { '2026-tui-June': 1000, '2026-tui-July': 200 }, breakdownNames: { '2026-tui-June': 'Tuition', '2026-tui-July': 'Tuition' },
          timestamp: corrected,
          studentId: 's1', studentName: 'Asha', category: 'General Fees', type: 'incoming', addedBy: 'a@x.in',
          recordedAt: SERVER_TIME, supersedes: 'p1',
          // Cash needs no reference, so the carried-forward UTR is dropped, as before.
          externalRef: '', receivedAt: corrected, periodKey: '2026-09', idempotencyKey: 'r-123', schemaVersion: 2,
        },
      },
    ]);
  });

  it('keeps a concession a concession, carries the reference forward and dates a server-time edit now', () => {
    const concession = { ...payment, type: 'discount', category: 'Discount', method: 'GPay/UPI', receivedAt: undefined, periodKey: undefined };
    const ops = correctionEntries({
      original: concession, originalId: 'p1', student: null, studentId: 's1', serverTime: SERVER_TIME, now: NOW, replacementId: 'r-9',
      corrected: { amount: 900, method: 'GPay/UPI', description: '', timestamp: SERVER_TIME, breakdown: {}, breakdownNames: {}, externalRef: undefined },
    });
    expect(ops[1].data).toMatchObject({ studentName: 'Asha', receivedAt: TS, periodKey: null, addedBy: 'Unknown' });
    expect(ops[2].data).toMatchObject({ type: 'discount', externalRef: 'UTR1', receivedAt: NOW, periodKey: '2026-09' });
  });
});

describe('concessionEntries', () => {
  it("writes today's concession document", () => {
    const ts = new Date(2026, 8, 1);
    expect(concessionEntries({
      amount: 2000, description: '', date: '2026-09-01', timestamp: ts, now: NOW,
      breakdown: { '2026-adm': 2000 }, breakdownNames: { '2026-adm': 'Admission' },
      student, studentId: 's1', by: 'a@x.in',
    })).toEqual([{
      op: 'set', as: 'concession', data: {
        amount: 2000, method: 'Concession', description: 'Fee Concession / Discount',
        date: '2026-09-01T00:00:00.000Z', timestamp: ts, category: 'Discount', type: 'discount', addedBy: 'a@x.in',
        breakdown: { '2026-adm': 2000 }, breakdownNames: { '2026-adm': 'Admission' },
        studentId: 's1', studentName: 'Asha',
      },
    }]);
  });

  it('dates an undated concession now', () => {
    const [{ data }] = concessionEntries({ amount: 1, description: 'Staff child', date: '', timestamp: SERVER_TIME, now: NOW, breakdown: {}, breakdownNames: {}, student, studentId: 's1' });
    expect(data).toMatchObject({ description: 'Staff child', date: NOW.toISOString(), timestamp: SERVER_TIME, addedBy: 'Unknown' });
  });
});

describe('deleteEntries / removeVoidEntries', () => {
  it('deletes a record with its linked reversals', () => {
    expect(deleteEntries({ txId: 'p1', linkedVoidIds: ['v1', 'v2'] })).toEqual([
      { op: 'delete', id: 'p1' }, { op: 'delete', id: 'v1' }, { op: 'delete', id: 'v2' },
    ]);
  });

  it('removes a reversal and restores its original only when asked', () => {
    expect(removeVoidEntries({ voidId: 'v1', restoreId: 'p1' })).toEqual([
      { op: 'delete', id: 'v1' }, { op: 'update', id: 'p1', data: { isVoided: false } },
    ]);
    expect(removeVoidEntries({ voidId: 'v1', restoreId: null })).toEqual([{ op: 'delete', id: 'v1' }]);
  });
});
