# Glossary

The words the school, the screens and the code use for the same things. Drafted by Claude
from the code on 2026-12-03 for the owner to correct; anything marked "(check)" is a guess.
Where a screen word and the stored name differ, both are given.

## Students

**On rolls**:
A student who is enrolled today: never discontinued, or discontinued with an exit date still
ahead. The day-by-day rule behind attendance, head counts and messages.
_Avoid_: Active (the directory filter still says "Active"; to be renamed), current

**Discontinued**:
A student who has left: their exit date has passed. The record is kept, never deleted, so
what they attended and paid stays visible. Stored as `enrollmentStatus: 'discontinued'` with
the exit date in `discontinuation`.
_Avoid_: Left, deleted, inactive, withdrawn

**Leaving**:
Discontinued with the exit date still ahead: still on rolls until that day.

**Re-enrolled**:
A discontinued student who came back. The earlier absence is kept in
`discontinuationHistory`; the months strictly between leaving and returning are not billed.
_Avoid_: Readmitted, reactivated

**Exit month waiver**:
The admin's choice not to bill the month a student leaves in (`waiveFinalMonth`).

**Portal phones**:
The parent numbers allowed to sign in to the parent portal (the Arattai mini app) for a
student: the father's and mother's numbers, unless an admin has turned that parent's access
off. Kept on the student as `portalPhones`. Emergency and physician numbers never count.

**Numbers that need fixing**:
Stored phone fields that can't be read as phone numbers, or hold more numbers than the field
takes (father, mother and emergency take two; staff and physician take one). Shown to admins
and PRO to fix by hand.

## Fees

**Fee plan**:
A named set of fee lines (one-time and monthly) for a school year, with a start month and a
billing cycle. A student's own copy of their plan, with what has been paid against each line,
lives with the student.
_Avoid_: Fee structure, package

**Requirement**:
One line a student owes under their plan: a one-time item, or one month of a monthly item.
Payments are split across requirements.
_Avoid_: Component (a component is the plan's fee line; a requirement is one charge of it), installment (check)

**Payment**:
Money received from a family and recorded against a student. Stored as a transaction with
`type: 'incoming'`. Each has a method; non-cash methods carry a reference number.
_Avoid_: Collection, receipt (the receipt is the printout), transaction (covers voids and concessions too)

**Concession**:
An amount the school lets a family off, recorded like a payment but with no money behind
it. Reduces what is owed; never counted as income. Stored as a transaction with
`type: 'discount'` (and on older rows category "Discount" / "Fee Concession"); the stored name
does not change.
_Avoid_: Discount (on screen), waiver, write-off

**Plan discount** (check):
A negative one-time line in a fee plan, taken off the plan's first lines. Different from a
concession, which is recorded later against one student.

**Void**:
Cancelling a recorded payment or concession: the original is flagged voided and a reversal
row with the negative amount is added. Nothing is edited or deleted. Un-voiding is admin-only.
_Avoid_: Delete, cancel, refund

**Correction**:
Changing a recorded payment. Shown to staff as "Edit", recorded as a void of the original
plus a new payment that supersedes it, so the ledger only ever grows.
_Avoid_: Edit (in the data), adjustment

**Fee entry only**:
Being allowed to record and void payments for one student at a time without seeing totals,
reports or settings. What the PRO role has.

**Closed period**:
A month that has been reconciled; payments dated in it can no longer change, and a later
correction goes into the open month.

## Staff

**Staff record**:
A member of staff in the Staff Directory: the person. Holds their one phone, their email, their
wallet and their app role (`appRole`). Their sign-in accounts, if any, belong to it by `staffId`
(docs/adr/0008-staff-record-is-the-person.md).

**App user**:
A staff member who can sign in (by email, by a code on Arattai, or both), with a role kept on
their staff record (admin, pro, teacher, staff). Admins can do everything; everyone else gets
what their role's permission group allows.
_Avoid_: Account, login

**Wallet**:
Money the school has handed a staff member to spend on its behalf, less what they have spent.
Funding adds to it; their wallet expenses take from it. The balance is worked out from those
entries.
_Avoid_: Petty cash (check), advance

**Staff left**:
A staff member who no longer works at the school: marked as left instead of deleted. They
can't sign in and drop out of lists, but their wallet and expense history is kept. A staff
record with no status is working.
_Avoid_: Deleted, removed, inactive

**Sign-in code**:
A one-time 6-digit code sent on Arattai that lets a teacher (or a parent) sign in to the web app with their
phone number instead of an email. An admin turns it on per teacher; never for admins or PRO.
_Avoid_: OTP, PIN

## Messages

**Template**:
A message Arattai has to approve before the school can send it outside a conversation, with
named blanks filled in when sent.

**Template states**:
Draft (created, not yet sent for review), Under review, Approved, Rejected, Update required
(Arattai wants changes; check), and no state (never submitted). An approved template that is changed
is resubmitted as a new pending version; the approved one keeps working until the new one is
approved.

**Staff notification**:
A message the app sends staff on Arattai when something happens (an approval is wanted or
decided, someone asks for access, a sign-in code). Wording is editable.

**WhatsApp inbox**:
The WhatsApp chats where parents write in and staff reply. The only WhatsApp feature left;
WhatsApp broadcasts and contact lists were retired.

**Broadcast**:
One template sent to every number on an audience list. Arattai only.
_Avoid_: Bulk message, campaign

## The app

**Release**:
One deployed version of the web app. The site keeps the files of the last 5 releases, so a
screen opened before a deploy keeps working.

**Update on navigation**:
When a newer release is live, the app loads it the next time the person moves to another
screen, never in the middle of one.
