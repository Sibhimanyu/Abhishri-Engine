# Parent portal

Parents sign in through the Arattai mini app or on the website with their phone number; they
don't see fees. The number must match a parent's number on their child's record. They see
that child's attendance, plus the school calendar and the latest weekly menu. SMS
(phone-number) sign-in is switched off: the website sends the code on Arattai instead.

## What parents see, and why it goes through the server

- **Profile: basics only.** Name, programme, joining date, and whether enrollment has
  ended. Not Aadhaar, address, medical notes or the other parent's details.
- **Attendance** month by month (status only, not which staff member marked it).
- **School calendar** and **weekly menu** (only menus an admin has approved; ones saved before approval existed still show).

Firestore rules can only allow or deny a whole document, so parents never read student
data directly. `getParentPortal` and `getParentAttendance`
(`functions/src/students/portal.js`) check the signed-in number on every call and
return only the fields above.

## Who can sign in

`students/{id}.portalPhones`: the E.164 form of `fatherPhone` and `motherPhone`
(`functions/src/shared/phone.mjs`), minus any parent an admin has removed.
`syncStudentPortalPhones` keeps it current whenever a record is written, and every
portal call re-checks the record itself.

- Both parents' numbers work. A parent with several children sees all of them.
- **Removing access** is admin-only: Student profile → Family Information → *Remove
  access*. This sets `portalAccess.<father|mother> = false` through
  `setParentPortalAccess`, takes effect on the parent's next request, and is logged
  in `audit_logs`. The number stays on the record. Editing the number later does not
  restore access.
- Emails grant no portal access, for parents or students. There is no student login.
- The iOS app is staff-only. The web login page is staff-only too (email or Google).

## Sign-in

Only Arattai custom tokens (`via=arattai` with `portalPhone`) are accepted by `getParentPortal`
and `getParentAttendance`. Phone-code (SMS) sessions get permission-denied. Two ways in, one
session (`mintParentToken`, `functions/src/auth/teacherSignIn.js`):

- **Arattai mini app:** `startArattaiMiniApp`. If Arattai shares no number, the page asks the
  parent to reopen it and allow Abhishri Academy to see their number.
- **Website:** the one Login screen, Phone number tab. `requestTeacherCode` sends a 6-digit
  code on Arattai to a number that is a parent (or an allowed staff member), and
  `verifyTeacherCode` returns the same parent token plus `source: 'web'`. The portal then
  shows, with a Sign out button (not shown inside the mini app). Same limits as staff codes:
  10 minutes, 5 tries, 3 codes an hour, 30 seconds apart. Needs the "Sign-in code" Arattai
  template approved (its wording is neutral: "Your Abhishri Academy sign-in code is ...").

## Who is this number

One function decides, for both ways in: `whoIsThis` in `functions/src/auth/teacherCode.js`.
Staff first (`admit()` passes: switched on, not left, not admin/PRO, account not disabled),
then parent (the number is on a student's `portalPhones` and that parent's access wasn't
removed: the same `childrenFor` check `getParentPortal` makes), else none. A number that is
both goes to the staff app, in the mini app and on the website. There is no "teacher or
parent?" question anywhere. A staff member whose sign-in an admin switched off sees that, not
the parent welcome.

## History

- 2026-12-03: teachers can open the mini app (staff session, or a chooser if also a parent).
- 2026-12-03: parents can also sign in on the website with their number (code on Arattai); the mini app no longer asks teacher or parent, `whoIsThis` decides from the number.
