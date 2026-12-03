# Roles and permissions

Who can do what in the staff app, and where that is decided. Live values are in
Firestore `permission_groups/{role}`; this file records them as of 2026-11-23. When you
change a role, update this file in the same PR.

## How access is resolved

1. **Access record:** `allowed_users/{email}` (a few older ones are keyed by UID) holds
   `role`, `isAdmin`, `staffId` (added as the server syncs it) and optionally `permissions`
   (a per-person override). Without a record the person sees "Access Unauthorized".
   **The role lives on the staff record** (`staff/{id}.appRole`: teacher, staff, pro or admin),
   with `emailSignIn` and `arattaiSignIn`. The `revokeStaffAccess` trigger copies it onto the
   person's accounts (and makes or removes the email account); the rules still read the
   account copy. A staff record without `appRole` (older records) keeps its account's role.
   See `docs/adr/0008-staff-record-is-the-person.md` and `functions/src/shared/person.mjs`.
2. **Admin:** `isAdmin: true` or `role: 'admin'` can do everything, with no permission checks.
3. **Role group:** otherwise permissions come from `permission_groups/{role}.permissions`.
   In `firestore.rules`, `permFor()` grants an action if the per-person override **or** the
   group says `true`. A key that is missing from a group counts as `false`.
4. **No fallback:** a role with no group document gets nothing beyond the person's own
   overrides (admins are unaffected). There are no built-in defaults
   (`docs/adr/0004-permissions-single-source.md`). Every role in use has a group document;
   create one before giving anyone a new role. The same rule is applied in three places that
   read the same documents: `firestore.rules` `permFor()`, `functions/src/shared/access.js`
   `resolveAccess()` and, in the web app, `frontend/src/utils/access.js` `access(userData)`.
   `functions/src/auth/permissionsMirror.js` still lists every key in `MODULE_ACTIONS` (the
   RTDB mirror drops keys it doesn't know) and still has its own `fallbackPerms()` (check:
   to be removed with the rest).
5. **Roles the app lets in:** `admin`, `staff`, `teacher` and `pro` (the `authorizedRoles`
   list in `frontend/src/App.jsx`). There is a `coordinator` group, but that role is
   **not** in the list, so a coordinator account would be turned away.
6. **Editing access:** only on the staff profile (Staff Directory, open the person, Edit):
   the "Sign-in methods" tiles (Email, Code on Arattai) and the "App access" role tiles. An
   admin can't change their own. Picking Admin keeps an account's Super Admin (`isAdmin`) flag;
   any other role clears it. Settings > Users is a read-only list of everyone who can sign in,
   each row opening their profile (or "Add as staff" for an account with no staff record).
   Permissions per role: change `permission_groups/{role}` in Firestore (console or a script).
   The `onPermissionGroupWrite` function then mirrors the change.
7. **Teachers with their own sign-in (Arattai code).** Besides the shared `staff@` email
   login, an admin can let an individual teacher sign in on the web with a one-time code sent
   on Arattai. In Staff Directory, open the teacher, press Edit, and tick "Allow sign-in with
   an Arattai code" (admins only; shown only when the staff record has a phone number). On
   the Login screen the teacher opens the Phone number tab, enters that number and then the
   6-digit code. The first successful sign-in creates `allowed_users/teacher_<staffId>`
   (`role`, `staffId`, `phone`, `via: 'arattai'`). The role is **Teacher or Staff**, set in the
   staff form's "App access" tiles and stored as `appRole` on the staff record (missing means
   teacher). Permissions come from `permission_groups/<role>`, and the account has no email, so
   it can't use
   features keyed on an email (approval notifications, audit-log entries, own-expense lookups).
   - **Also in the Arattai mini app:** the same people (same switch, same exclusions) can open
     the mini app and get this account without a code, because Arattai shares their verified
     number (`startArattaiMiniApp` calls the same `admit()`; the token also has `source:
     'miniapp'`). If the number is also a parent's they choose teacher or parent. See
     `docs/parent-portal.md`.
   - **Changing the role:** edit `appRole` (the tiles); the `revokeStaffAccess` trigger updates
     an existing `allowed_users/teacher_<staffId>`, and each sign-in re-applies it. Only
     'teacher' and 'staff' are honoured (`arattaiRoleFor`), whatever the field holds.
   - **Never for admins or PRO:** a staff member whose app account is `admin`, Super Admin or
     `pro` never gets a code; they stay email-only.
   - **Turning it off:** untick the box. New codes stop, and saving also deletes
     `allowed_users/teacher_<staffId>`, which ends an open session's access.
   - **Switching one teacher off without touching the staff record:** set `disabled: true`
     (or `revoked: true`) on `allowed_users/teacher_<staffId>`; the code is refused. Don't
     just delete the document while the box is still ticked: the next sign-in recreates it.
   - **Needs the "Sign-in code" Arattai template** approved (Settings > Templates).
     It is sent even when staff notifications are switched off.
   - Codes last 10 minutes, 5 wrong tries kill a code, at most 3 codes an hour per number,
     30 seconds between codes. Only a hash is stored (`sign_in_codes`, no client access).
8. **Parents** are not staff roles. They sign in through the Arattai mini app or with a code
   on the website's Phone number tab (see `parent-portal.md`). `whoIsThis` decides from the
   number; a number that is both staff and parent gets the staff app.

## Roles in plain words

| Role | Who it is for | In short |
|---|---|---|
| **admin** | School owners and managers | Everything, including permanently deleting payments, un-voiding, fee plans and settings. |
| **pro** | Front office | Students and attendance (can edit), Smart Campus control. Staff: **view only**; no Users & roles page. Fees: **log monthly payments and void them only**. No totals, dashboard, reports, All Transactions, discounts or Configure Payment. Own expenses and wallet. |
| **teacher** | Teachers, including the shared `staff@` classroom login | Student directory (view) and marking student attendance. No Staff Directory, staff attendance or Accounting. |
| **staff** | Other staff | View the staff and student directories and attendance. Own expenses and wallet. |
| **coordinator** | (unused; see "Roles the app lets in" above) | Directories and attendance (manage), fee dashboard, ledger and reports (view), WhatsApp send and broadcast. |
| **class_teacher**, **receptionist** | (unused; kept on purpose) | Older groups with keys the app no longer reads (`add`, `edit`, `attendance_*`). |

## Permission keys

| Module | Key | Allows |
|---|---|---|
| staff_directory | view / manage / delete | See, edit, delete staff records |
| student_directory | view / manage / delete | See, edit, delete students (`view` also exposes `students.financialSummary`, a student's own fee totals) |
| attendance | view / mark / edit | See, mark, change past attendance |
| fees_accounting | view | Fee screens with totals; reads all transactions |
| | view_dashboard | Fee dashboard and collection totals; collection-group reads |
| | ledger | Full ledger and fee collection lists with totals |
| | config | Fee plans, Configure Payment, discounts |
| | trans_add | Log payments. On its own it opens Fee Collection in **entry-only mode**: one student's ledger at a time, no totals |
| | trans_void | Void a payment (marks it voided and adds a reversal row in the same batch). Un-void is admin-only |
| | trans_delete | Edit (update) `collections` receipts; also used for staff wallet entries. Does **not** allow deleting transactions; only admins can |
| | exp_own / exp_all | Own expenses / everyone's expenses |
| | wallet_view_own / wallet_edit_own | Own staff wallet |
| | salaries_view / salaries_process | Salaries (in some groups only) |
| whatsapp_sender | access / broadcast / manage | WhatsApp chat inbox (any of the three opens it). WhatsApp broadcasts were retired on 2026-12-03, so `broadcast` and `manage` no longer unlock anything else |
| arattai_sender | access / broadcast / manage | Arattai sending. No group sets these, so they are false for everyone except admins |
| smart_campus | view / control / scenes / config | Smart Campus devices |

## Live values (`permission_groups`, 2026-12-03)

✓ means true; anything not listed is false.

| Key | pro | teacher | staff | coordinator |
|---|---|---|---|---|
| staff_directory | view | — | view | view, manage |
| student_directory | view, manage | view | view | view, manage |
| attendance | view, mark, edit | view, mark | view | view, mark, edit |
| fees_accounting | trans_add, trans_void, exp_own, wallet_view_own | — | exp_own, wallet_view_own | view, view_dashboard, ledger, exp_own, wallet_view_own |
| whatsapp_sender | — | — | — | access, broadcast |
| smart_campus | view, control | — | — | view |

## Enforcement notes

- **Payments are an append-only ledger.** A posted transaction can only have `isVoided`
  flipped. Correcting one means void plus a new entry. Delete is admin-only in the rules.
- **Fee entry only (`trans_add` without view/ledger/view_dashboard):** the rules let it read
  `students/{id}/transactions` and `students/{id}/fee_ledger` one student at a time. The
  `{path=**}/transactions` collection-group rule (dashboards, totals, reports) does not
  include it. The screens use `frontend/src/utils/feeAccess.js` to decide what to show.
- **Known gap:** `students.financialSummary` (paid, annual fee, remaining) is readable by
  anyone with `student_directory.view`. The screens hide it from fee-entry-only roles;
  the database does not.
- **iOS app:** `Permissions.swift` has its own defaults. Its Fees tab needs `ledger` or
  `view`, so PRO doesn't see it, and it has no void button.
- **Rules and list queries:** a rule that calls a function on a document field (for
  example `field.lower() == authEmail()`) can't be proven for a `where(field == x)`
  query, so the whole list is denied. Compare the field directly as well.

## History

- 2026-09-28: email-only staff sign-in. Teachers limited to students and student attendance.
- 2026-11-23: PRO gets fee entry: log and void only (Heresay r_SAWW2dXt-Ua3idNB, PR #96).
  New key `trans_void`.
- 2026-12-03: PRO `staff_directory.manage` set to false: staff view-only, no Users & roles.
- 2026-12-03: the built-in default permissions were removed from the rules, the server and
  the web app. A missing group document now means no permissions.
- 2026-12-03: Arattai-code sign-in is no longer always teacher: Teacher or Staff, chosen per
  person (`appRole` on the staff record). Admins and front office stay email-only.
- 2026-12-03: teachers (Arattai-code sign-in switched on) can also open the Arattai mini app, signed in
  as their staff account; item 7.
- 2026-12-03: one standard Login screen (Google, Email, Phone number); the "New here?", "forgot password" and "Teacher? Sign in with Arattai" links are gone. The Arattai mini app no longer asks teacher or parent: staff if `admit()` passes, else parent.
- 2026-12-03: the staff record is the person: the role is `appRole` on the staff record for
  everyone (not only code sign-in), copied to their accounts by the server; accounts get
  `staffId`; new staff get generated ids; Settings > Users is read-only; notifications use only
  the staff record's phone (`configs/arattai_notify.phoneMap` and the account phone copy are no
  longer read). An `appRole` of admin or pro switches code sign-in off.
