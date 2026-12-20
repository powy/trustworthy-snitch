import { describe, expect, it } from 'vitest';
import { formatTurnTime } from './format-turn-time.ts';

describe('formatTurnTime', () => {
  it.each([
    [0, '0:00'],
    [5.5, '0:05'],
    [65, '1:05'],
    [3723, '1:02:03'],
  ])('MEET-R15: %f seconds are written %s', (seconds, expected) => {
    expect(formatTurnTime(seconds)).toBe(expected);
  });
});
