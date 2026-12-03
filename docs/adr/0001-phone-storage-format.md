# Phone numbers are stored as E.164, and only when someone edits them

Phone fields used to hold whatever staff typed ("98765 43210", "098765-43210", two numbers, notes),
and every reader guessed its own way. Decided 2026-11-30: a number that is added or edited is stored
as E.164 (`+919876543210`; two numbers joined by ", "), parsed by one shared module
(`functions/src/shared/phone.mjs`) used by the web app and the server. Untouched numbers stay exactly
as stored; there is no bulk rewrite.

## Consequences

- Readers must keep accepting both shapes, old free text and E.164.
- A save is refused when a field the person changed can't be read, with a message naming the problem.
  An old bad number never blocks a save, so bad numbers are found through "numbers that need fixing"
  and fixed by hand.
- Father, mother and emergency fields may hold two numbers; staff and physician one. Foreign numbers
  only with `+` and the country code.
- The Arattai lookup key (`arattaiNumber`) is a different, older form that must never change: stored
  chat ids and sign-in hashes depend on it.
