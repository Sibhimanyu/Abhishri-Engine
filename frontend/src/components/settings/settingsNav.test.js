import { describe, it, expect } from 'vitest';
import { visibleSections, resolveSettingsPath, findItem, firstItemPath, groupOf } from './settingsNav';

const admin = { isAdmin: true };
const staffManager = { permissions: { staff_directory: { manage: true } } };
const legacyStaffManager = { permissions: { staff_directory: true } };
const teacher = { permissions: {} };
const labels = (sections) => sections.map(s => [s.label, s.items.map(i => i.label)]);

describe('visibleSections', () => {
  it('shows every group and item to an admin, in order', () => {
    expect(labels(visibleSections(admin))).toEqual([
      ['People & access', ['Users & roles']],
      ['School', ['Attendance location', 'Expense categories', 'Smart campus devices']],
      ['Messages', ['Staff notifications', 'Staff phone numbers', 'Message templates']],
      ['Connections', ['Arattai', 'WhatsApp']],
      ['Activity', ['Activity log']],
    ]);
  });
  it('shows only Users & roles to someone who can manage staff, and drops empty groups', () => {
    expect(labels(visibleSections(staffManager))).toEqual([['People & access', ['Users & roles']]]);
    expect(labels(visibleSections(legacyStaffManager))).toEqual([['People & access', ['Users & roles']]]);
  });
  it('shows nothing to anyone else', () => {
    expect(visibleSections(teacher)).toEqual([]);
    expect(visibleSections(null)).toEqual([]);
  });
});

describe('resolveSettingsPath', () => {
  it('maps every old tab URL to its new path', () => {
    expect(resolveSettingsPath('/settings/users')).toBe('/settings/users-and-roles');
    expect(resolveSettingsPath('/settings/attendance')).toBe('/settings/attendance-location');
    expect(resolveSettingsPath('/settings/entities')).toBe('/settings/smart-campus-devices');
    expect(resolveSettingsPath('/settings/audit')).toBe('/settings/activity-log');
    expect(resolveSettingsPath('/settings/audit-log')).toBe('/settings/activity-log');
    expect(resolveSettingsPath('/settings/notification-log')).toBe('/settings/activity-log');
  });
  it('leaves already-current paths alone, including template deep links', () => {
    for (const p of ['/settings/arattai', '/settings/whatsapp', '/settings/staff-notifications', '/settings/staff-phone-numbers', '/settings/activity-log', '/settings/expense-categories',
      '/settings/templates', '/settings/templates/new', '/settings/templates/edit/abc', '/settings/templates/staff/fee_due']) {
      expect(resolveSettingsPath(p)).toBe(p);
    }
  });
  it('keeps any trailing path when renaming', () => {
    expect(resolveSettingsPath('/settings/users/extra')).toBe('/settings/users-and-roles/extra');
    expect(resolveSettingsPath('/settings/users/')).toBe('/settings/users-and-roles');
  });
  it('returns null for the settings root and unknown sections', () => {
    expect(resolveSettingsPath('/settings')).toBeNull();
    expect(resolveSettingsPath('/settings/')).toBeNull();
    expect(resolveSettingsPath('/settings/nope')).toBeNull();
  });
});

describe('findItem / firstItemPath', () => {
  it('finds the item for a current path, including template sub-routes', () => {
    expect(findItem('/settings/templates/staff/fee_due').label).toBe('Message templates');
    expect(findItem('/settings/activity-log').label).toBe('Activity log');
    expect(findItem('/settings')).toBeNull();
  });
  it('picks the first visible item as the desktop landing page', () => {
    expect(firstItemPath(admin)).toBe('/settings/users-and-roles');
    expect(firstItemPath(teacher)).toBeNull();
  });
});

describe('groupOf', () => {
  it('finds the top tab for a page, among the groups this person can see', () => {
    const sections = visibleSections(admin);
    expect(groupOf(sections, 'staff-phone-numbers').id).toBe('messages');
    expect(groupOf(sections, 'users-and-roles').id).toBe('people');
    expect(groupOf(sections, 'nope')).toBeNull();
  });

  it('every group has an icon for its tab', () => {
    for (const g of visibleSections(admin)) expect(g.icon).toBeTruthy();
  });
});
