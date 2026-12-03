# The staff record is the person

A person was spread over the staff record and up to two sign-in accounts (`allowed_users/{email}`,
`allowed_users/teacher_<staffId>`), each with its own role and phone, matched to each other by email
in several places. Decided by the owner on 2026-12-03 (spec 07): the staff record is the person.

- Every sign-in account belongs to exactly one staff record, by `staffId`. Older email accounts
  without it are matched by email (the record whose id or `email` field is that email) in
  `functions/src/shared/person.mjs` and nowhere else; the fallback goes once all accounts carry `staffId`.
- The role is `staff.appRole` ('teacher' | 'staff' | 'pro' | 'admin'), with `emailSignIn` and
  `arattaiSignIn` beside it. The staff trigger (`functions/src/auth/staffAccessTrigger.js`) copies
  role, `isAdmin` and `staffId` onto the person's accounts and makes, removes or moves the email
  account. The rules still read the account copy; nobody edits it from the app.
- One phone per person: `staff.phone`. Notifications read nothing else.
- Staff ids never change. New staff get generated ids; the email is an editable field.
- Access is edited only on the staff profile; Settings > Users is read-only.

## Consequences

- Records written before this have no `appRole` / `emailSignIn`: readers fall back to the email
  account (`roleOf`, `emailSignInOf`) until an admin saves the profile.
- An `appRole` of admin or pro means email only: code sign-in is refused and its account removed.
- An admin's account is never removed by the trigger (logged instead), as with leaving.
