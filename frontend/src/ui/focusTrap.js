// Keyboard rules for Modal, kept apart from React so they can be tested on their own.

export const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';

/**
 * Where Tab should go inside a modal. `list` is the modal's focusable elements in order,
 * `current` the focused element. Returns the element to focus, 'panel' when the modal has
 * nothing focusable (focus the panel itself), or null to let the browser move focus.
 */
export function trapTarget(list, current, backwards) {
  if (list.length === 0) return 'panel';
  const first = list[0];
  const last = list[list.length - 1];
  if (!list.includes(current)) return backwards ? last : first;
  if (backwards && current === first) return last;
  if (!backwards && current === last) return first;
  return null;
}

// Open modals, oldest first. A modal opened from inside another one sits on top, and only
// the top one answers Escape.
const layers = [];
let nextId = 1;

export function pushLayer() {
  const id = nextId++;
  layers.push(id);
  return id;
}

export function popLayer(id) {
  const i = layers.indexOf(id);
  if (i !== -1) layers.splice(i, 1);
}

export function isTopmost(id) {
  return layers[layers.length - 1] === id;
}

/** How many modals are open (the page behind stops scrolling while any is). */
export function openLayers() {
  return layers.length;
}
