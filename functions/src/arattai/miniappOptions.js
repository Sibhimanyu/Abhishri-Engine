// Which ways in the Arattai mini app offers a number it has just been given. Pure, so it is
// tested without Firebase. The inputs come from the callers' existing checks: the parent
// lookup (students/portal childrenFor) and the staff admission (auth/teacherCode `admit`, the
// same decision the website's code sign-in makes), so no rule is repeated here.
//
//   childCount  how many children list this number as a parent
//   staff       the result of admit(): { ok: true, ... } | { ok: false, reason } | null
//
// Returns { options: ['staff'?, 'parent'?], staffDisabled }. Empty options means neither
// (the mini app then shows its usual welcome). staffDisabled is true when the number is a
// staff member whose sign-in an admin switched off, so the page can say so.
function miniAppOptions({ childCount, staff }) {
  const options = [];
  if (staff && staff.ok) options.push("staff");
  if (childCount > 0) options.push("parent");
  return { options, staffDisabled: !!staff && !staff.ok && staff.reason === "disabled" };
}

module.exports = { miniAppOptions };
