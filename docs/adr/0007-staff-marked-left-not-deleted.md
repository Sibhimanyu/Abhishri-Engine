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
