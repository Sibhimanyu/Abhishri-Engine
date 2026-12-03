/**
 * A staff member's wallet: the money the school hands them (funding) and what they spend
 * from it. THE one rule for which rows belong to a wallet and what it holds, shared by
 * the nightly/triggered resync that stores staff.walletBalance (fees/triggers.js), My
 * Expenses and Staff Wallets. Same shared-ESM arrangement as feeTx.mjs.
 *
 * A row belongs to a wallet by staffId alone (decision 20, 2026-11-30). Matching by
 * email as well made the screens count rows the stored balance did not; rows carrying
 * the staffId of a deleted staff record are re-linked by a data fix, not by this rule.
 * Sign: 'funding' credits; everything else ('expense', legacy 'spend') debits.
 */
export const WALLET_SOURCE = 'staff_wallet';

/** The rows of one staff member's wallet, in the order given. */
export function walletRows(expenses, { staffId } = {}) {
  if (!staffId) return [];
  return (expenses || []).filter(e => e && e.source === WALLET_SOURCE && e.staffId === staffId);
}

/** { credits, debits, balance } of one staff member's wallet. */
export function walletTotals(expenses, { staffId } = {}) {
  let credits = 0;
  let debits = 0;
  // A running balance in row order, as the stored balance has always been summed, so
  // fractional amounts round exactly as before (credits - debits can differ in the
  // last bit).
  let balance = 0;
  walletRows(expenses, { staffId }).forEach(e => {
    const amount = e.amount || 0;
    if (e.type === 'funding') { credits += amount; balance += amount; } else { debits += amount; balance -= amount; }
  });
  return { credits, debits, balance };
}
