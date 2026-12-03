import { useState } from 'react';
import { Plus, Eye, EyeOff } from 'lucide-react';
import Button from '../ui/Button';
import Alert from '../ui/Alert';
import { controlClass } from '../ui/styles';
import { useExpenseCategories, saveExpenseCategories } from '../utils/useExpenseCategories';
import { addCategory, setCategoryHidden, MAX_CATEGORY_LENGTH } from '../utils/expenseCategories';
import { useAuth } from '../context/AuthContext';
import { logAudit } from '../utils/auditLog';

// Settings > Expense Categories: the list staff pick from when logging an expense
// (configs/expense_categories). Add or hide only; renaming would orphan old expenses.

export default function AdminExpenseCategories() {
  const { currentUser } = useAuth();
  const { pickable, all, stored } = useExpenseCategories();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const visible = new Set(pickable);

  const save = async (result, audit) => {
    if (result.error) { setError(result.error); return false; }
    setBusy(true); setError('');
    try {
      await saveExpenseCategories(result.doc);
      logAudit({ ...audit, module: 'settings', performedBy: currentUser?.email });
      return true;
    } catch (err) {
      setError(err.message || 'Could not save.');
      return false;
    } finally { setBusy(false); }
  };

  const onAdd = async (e) => {
    e.preventDefault();
    const result = addCategory(stored, name);
    if (await save(result, { action: 'EXPENSE_CATEGORY_ADD', targetName: name.trim(), details: { name: name.trim() } })) setName('');
  };
  const toggle = (n, hidden) => save({ doc: setCategoryHidden(stored, n, hidden) },
    { action: hidden ? 'EXPENSE_CATEGORY_HIDE' : 'EXPENSE_CATEGORY_UNHIDE', targetName: n, details: { name: n } });

  return (
    <div className="max-w-2xl space-y-6">
      <p className="text-sm text-brand-text-dim">The choices staff see when logging an expense. Hiding one keeps it on past expenses and reports.</p>

      <form onSubmit={onAdd} className="bg-brand-bg border border-brand-card-border rounded-xl p-4 flex flex-col sm:flex-row gap-3">
        <input
          value={name} onChange={e => { setName(e.target.value); setError(''); }}
          maxLength={MAX_CATEGORY_LENGTH + 10} placeholder="New category, e.g. Festival Decor"
          aria-label="New category"
          className={`flex-1 ${controlClass}`}
        />
        <Button type="submit" variant="primary" icon={Plus} disabled={busy || !name.trim()}>
          Add
        </Button>
      </form>
      {error && <Alert tone="error">{error}</Alert>}

      <ul className="border border-brand-card-border rounded-xl divide-y divide-brand-card-border">
        {all.map(n => {
          const shown = visible.has(n);
          return (
            <li key={n} className="flex items-center justify-between gap-3 px-4 py-3">
              <span className={shown ? 'text-brand-text font-medium' : 'text-brand-text-dim line-through'}>{n}</span>
              <Button variant="ghost" size="sm" icon={shown ? EyeOff : Eye} onClick={() => toggle(n, shown)} disabled={busy}>
                {shown ? 'Hide' : 'Unhide'}
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
