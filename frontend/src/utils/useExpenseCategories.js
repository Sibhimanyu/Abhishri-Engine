import { useEffect, useMemo, useState } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { firestore } from '../firebase';
import { resolveCategories } from './expenseCategories';

const categoriesDoc = () => doc(firestore, 'configs', 'expense_categories');

/**
 * Expense categories for pickers and reports; callers never touch Firestore for them.
 * `used`: category names found on existing records (pass a memoised array), so reports keep showing them.
 * Returns { pickable, all, stored }; `stored` is the saved doc for the admin editor.
 * Falls back to the defaults while loading or if the doc can't be read.
 */
const NO_USED = [];
export function useExpenseCategories(used = NO_USED) {
  const [stored, setStored] = useState(undefined);
  useEffect(() => {
    const unsub = onSnapshot(categoriesDoc(), (snap) => setStored(snap.data()),
      (err) => console.warn('Failed to load expense categories:', err));
    return () => unsub();
  }, []);
  const resolved = useMemo(() => resolveCategories(stored, used), [stored, used]);
  return { ...resolved, stored };
}

/** Saves a doc made by addCategory / setCategoryHidden. Admin only (enforced by the rules). */
export function saveExpenseCategories(nextDoc) {
  return setDoc(categoriesDoc(), nextDoc);
}
