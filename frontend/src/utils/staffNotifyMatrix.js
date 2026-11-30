import { EVENTS, mergeMessages } from '../../../functions/src/shared/staffMessages.mjs';
import { templateStatus } from '../components/StaffMessageWording';

// "Who gets what" for Settings > Staff notifications: each situation, the messages it sends,
// who each message goes to, and where that message's Arattai template stands.
// Mirrors what functions/src/notify/triggers.js sends; the test checks every EVENT is listed once.

const ADMINS = 'admins';
const REQUESTER = 'requester';
const SIGNER = 'signer';

const SITUATIONS = [
  { id: 'requested', label: 'Teacher asks for approval', messages: [{ event: 'approvalRequested', to: ADMINS }] },
  { id: 'approved', label: 'Admin approves it', messages: [
    { event: 'approvalOutcomeApproved', to: REQUESTER },
    { event: 'approvalDecidedApproved', to: ADMINS, fyi: true },
  ] },
  { id: 'returned', label: 'Admin sends it back', messages: [
    { event: 'approvalOutcomeReturned', to: REQUESTER },
    { event: 'approvalDecidedReturned', to: ADMINS, fyi: true },
  ] },
  { id: 'access', label: 'Someone asks for access', messages: [{ event: 'accessRequest', to: ADMINS }] },
  { id: 'birthdays', label: 'Tamil birthdays (daily)', messages: [{ event: 'birthdays', to: ADMINS }] },
  // Sent straight away whatever the on/off switch says.
  { id: 'signin', label: 'Teacher signs in', messages: [{ event: 'signInCode', to: SIGNER, gated: false }] },
];

function audienceFor(to, { people, groupId }) {
  if (to === REQUESTER) return { kind: REQUESTER, text: 'The teacher who asked' };
  if (to === SIGNER) return { kind: SIGNER, text: 'That teacher' };
  if (groupId) return { kind: 'group', group: groupId };
  const admins = (people || []).filter(p => p.isAdmin).map(p => ({ email: p.email, name: p.name || p.email, hasPhone: Boolean(p.phone) }));
  return {
    kind: ADMINS, people: admins, missingPhone: admins.filter(p => !p.hasPhone).map(p => p.name),
    ...(people ? {} : { loading: true }),
  };
}

/**
 * The page's table: [{ id, label, rows: [{ event, label, fyi, gated, audience, status }] }].
 * `people` is the server's recipient list (null while loading), `groupId` the Arattai admins'
 * group (when set it stands in for "all admins"), `overrides` configs/staff_messages.
 */
export function staffNotifyMatrix({ people, groupId = '', overrides } = {}) {
  const merged = mergeMessages(overrides);
  return SITUATIONS.map(s => ({
    id: s.id,
    label: s.label,
    rows: s.messages.map(m => ({
      event: m.event,
      label: EVENTS[m.event].label,
      fyi: Boolean(m.fyi),
      gated: m.gated !== false,
      audience: audienceFor(m.to, { people, groupId }),
      status: templateStatus(merged[m.event], overrides?.[m.event]?.arattai),
    })),
  }));
}
