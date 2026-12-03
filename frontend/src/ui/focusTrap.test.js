import { describe, it, expect } from 'vitest';
import { trapTarget, isTopmost, pushLayer, popLayer } from './focusTrap';

const a = { name: 'a' }, b = { name: 'b' }, c = { name: 'c' };

describe('trapTarget (Tab inside a modal)', () => {
  it('wraps from the last element to the first on Tab', () => {
    expect(trapTarget([a, b, c], c, false)).toBe(a);
  });
  it('wraps from the first element to the last on Shift+Tab', () => {
    expect(trapTarget([a, b, c], a, true)).toBe(c);
  });
  it('lets the browser move focus inside the list', () => {
    expect(trapTarget([a, b, c], a, false)).toBeNull();
    expect(trapTarget([a, b, c], c, true)).toBeNull();
  });
  it('pulls focus back in when it is outside the modal', () => {
    expect(trapTarget([a, b, c], { name: 'outside' }, false)).toBe(a);
    expect(trapTarget([a, b, c], { name: 'outside' }, true)).toBe(c);
  });
  it('has nothing to move to when the modal has no focusable element', () => {
    expect(trapTarget([], a, false)).toBe('panel');
  });
});

describe('modal layers (Escape closes only the top one)', () => {
  it('tracks the topmost open modal', () => {
    const one = pushLayer();
    expect(isTopmost(one)).toBe(true);
    const two = pushLayer();
    expect(isTopmost(one)).toBe(false);
    expect(isTopmost(two)).toBe(true);
    popLayer(two);
    expect(isTopmost(one)).toBe(true);
    popLayer(one);
  });
});
