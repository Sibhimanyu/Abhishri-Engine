# Staff are marked as left, not deleted

Deleting a staff record lost their wallet and expense history (orphaning wallet rows under a staffId
that no longer existed), and the browser-side clean-up of their sign-in could fail silently, leaving a
teacher's access in place. Decided 2026-11-30: "Mark as left" replaces Delete. The record gains a
status; a missing status means working. Marking someone as left has the server revoke their sign-in
(delete their access record, revoke tokens) and drops them from lists, while their wallet and expense
history is kept.

## Consequences

- Every list of staff must filter out those who have left; readers treat a missing status as working.
- Wallet and expense rows always point at an existing staff record.
- Being implemented with the server-side teacher-access work (check field names when it lands).

## Amendment (2026-12-03): permanent delete for some leavers

Admins may now delete a staff record permanently, but only when all of these hold
(`frontend/src/utils/staffDeletion.js`, checked in `StaffProfile.jsx` before deleting):

- the person is already marked as left;
- no expense or wallet rows point at them (the `expenses` collection, which also holds wallet
  rows, has nothing matching their `staffId`, `staffEmail` or `createdBy`);
- they have no admin account (admins keep access when they leave, so that is removed first).

Anyone else stays marked as left. So the guarantee above still holds: wallet and expense rows
always point at an existing staff record, because a record with any such row can't be deleted.
The server (`revokeStaffAccess`) still removes the deleted person's sign-in.
