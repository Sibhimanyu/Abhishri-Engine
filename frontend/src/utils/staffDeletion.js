// When a staff record may be deleted for good (Staff Directory, admins only).
//
// Only people already marked as left. Not when expenses or wallet entries point at them:
// those rows find their person by staffId / email, and deleting the record would leave money
// with no name on it (keep them as left instead). Not an admin's record: admins keep their
// access when they leave (auth/staffAccess.js), so take admin away first.

/** Why this record can't be deleted, or null when it can. */
export function deletionBlock({ profile, moneyRecords, adminAccount }) {
  const name = profile?.name || 'This person';
  if (profile?.status !== 'left') return `${name} is still active. Mark them as left first.`;
  if (adminAccount) return `${name} has an admin account. Remove their admin access in Settings › Users first.`;
  if (moneyRecords > 0) return `${name} has expenses or wallet entries, so their record has to stay to keep that history. They stay marked as left.`;
  return null;
}
