import { describe, expect, it } from 'vitest';
import { cardPath } from './card-path.js';

const deck = { left: 100, top: 20, width: 60, height: 84 };
const slot = { left: 200, top: 320, width: 30, height: 42 };

describe('card flights', () => {
  it('lands centered at the destination scale after one continuous arc', () => {
    const path = cardPath(deck, slot, false, false);
    expect(path.transform[0]).toBe('translate3d(0px, 0px, 0) rotate(0deg) scale(1, 1)');
    expect(path.transform.at(-1)).toBe('translate3d(85px, 279px, 0) rotate(0deg) scale(0.5, 0.5)');
    expect(path.opacity.at(-1)).toBe(0);
    const y = path.transform.map(frame => parseFloat(frame.split(', ')[1]));
    const steps = y.slice(1).map((value, i) => value - y[i]);
    expect(Math.min(...steps)).toBeGreaterThan(0);
    expect(steps[10]).toBeGreaterThan(steps[0] * 3);
    expect(steps[10]).toBeGreaterThan(steps.at(-1)! * 3);
  });

  it('separates a pair crossing in opposite directions and tolerates coincident centers', () => {
    const other = { ...deck, top: 420 };
    expect(cardPath(deck, other, true, false).transform[10]).toContain('translate3d(46px, 200px');
    expect(cardPath(other, deck, true, false).transform[10]).toContain('translate3d(-46px, -200px');
    expect(cardPath(deck, deck, true, true).transform.join('')).not.toMatch(/NaN|Infinity/);
  });
});
