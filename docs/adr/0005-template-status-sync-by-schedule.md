# Template statuses are synced from Arattai on a schedule, not only by webhook

Arattai approved the teacher sign-in template on 2026-12-03 but its approval webhook never arrived,
so the app kept it at "under review" and refused to send sign-in codes. Decided: the webhook stays the
fast path, and a scheduled job every 30 minutes asks Arattai about every staff template still in
review (draft or under review, live or pending) and records the outcome through the same code as the
webhook. "Refresh statuses" uses that code for all templates.

## Consequences

- A missed webhook delays a status change by at most about 30 minutes instead of forever.
- The webhook and the schedule must keep sharing one way of applying a status, so they never disagree.
