import { describe, it, expect } from 'vitest';
import {
  DEFAULT_EXPENSE_CATEGORIES, resolveCategories, addCategory, setCategoryHidden, withCurrent,
} from './expenseCategories';

describe('resolveCategories', () => {
  it('offers every default when nothing is saved', () => {
    const { pickable } = resolveCategories(undefined);
    expect(pickable).toEqual(expect.arrayContaining([
      'Office Supplies', 'Maintenance', 'Utility Bills', 'Transport',
      'Meals/Entertainment', 'Refreshments', 'Miscellaneous',
    ]));
  });

  it('keeps the old wallet-only "Transport/Travel" for reports but not in pickers', () => {
    const { pickable, all } = resolveCategories(undefined);
    expect(all).toContain('Transport/Travel');
    expect(pickable).not.toContain('Transport/Travel');
  });

  it('adds saved categories after the defaults', () => {
    const { pickable } = resolveCategories({ list: [{ name: 'Festival Decor' }] });
    expect(pickable[pickable.length - 1]).toBe('Festival Decor');
  });

  it('hides a category from pickers but keeps it in the full list', () => {
    const { pickable, all } = resolveCategories({ list: [{ name: 'Refreshments', hidden: true }] });
    expect(pickable).not.toContain('Refreshments');
    expect(all).toContain('Refreshments');
  });

  it('adds categories found on old records to the full list only, deduped ignoring case', () => {
    const { pickable, all } = resolveCategories(undefined, ['Old Thing', 'office supplies']);
    expect(all).toContain('Old Thing');
    expect(pickable).not.toContain('Old Thing');
    expect(all.filter(n => n.toLowerCase() === 'office supplies')).toHaveLength(1);
  });

  it('ignores a malformed stored doc', () => {
    expect(resolveCategories({ list: 'nope' }).pickable).toEqual(resolveCategories(undefined).pickable);
    expect(resolveCategories({ list: [null, 5, { name: '  ' }] }).all.length).toBe(DEFAULT_EXPENSE_CATEGORIES.length);
  });
});

describe('addCategory', () => {
  it('trims, collapses spaces and appends', () => {
    const r = addCategory(undefined, '  Festival   Decor ');
    expect(r.error).toBeUndefined();
    expect(r.doc.list.at(-1)).toEqual({ name: 'Festival Decor' });
  });

  it('rejects empty names', () => {
    expect(addCategory(undefined, '   ').error).toMatch(/enter/i);
  });

  it('rejects a duplicate ignoring case, including defaults', () => {
    expect(addCategory(undefined, 'office supplies').error).toMatch(/already/i);
  });

  it('points at unhiding when the duplicate is hidden', () => {
    const doc = { list: [{ name: 'Festival Decor', hidden: true }] };
    expect(addCategory(doc, 'festival decor').error).toMatch(/hidden/i);
  });

  it('rejects names over 40 characters', () => {
    expect(addCategory(undefined, 'x'.repeat(41)).error).toMatch(/40/);
  });
});

describe('setCategoryHidden', () => {
  it('hides a default by saving an override', () => {
    const doc = setCategoryHidden(undefined, 'Refreshments', true);
    expect(resolveCategories(doc).pickable).not.toContain('Refreshments');
  });

  it('unhides it again', () => {
    const hidden = setCategoryHidden(undefined, 'Refreshments', true);
    const back = setCategoryHidden(hidden, 'Refreshments', false);
    expect(resolveCategories(back).pickable).toContain('Refreshments');
  });

  it('does not mutate the doc it was given', () => {
    const doc = { list: [{ name: 'A' }] };
    setCategoryHidden(doc, 'A', true);
    expect(doc.list[0].hidden).toBeUndefined();
  });
});

describe('withCurrent', () => {
  it('keeps an expense’s own hidden category selectable when editing it', () => {
    expect(withCurrent(['A', 'B'], 'Old')).toEqual(['A', 'B', 'Old']);
    expect(withCurrent(['A', 'B'], 'a')).toEqual(['A', 'B']);
    expect(withCurrent(['A'], '')).toEqual(['A']);
  });
});
