import { describe, expect, it } from 'vitest';
import { formatDurationMinutes, formatMeetingDate } from './format.ts';

describe('formatDurationMinutes', () => {
  it.each([
    [0, '0 min'],
    [45, '45 min'],
    [60, '1 h'],
    [65, '1 h 05'],
    [150, '2 h 30'],
  ])('MEET-R15: %i minutes are written %s', (minutes, expected) => {
    expect(formatDurationMinutes(minutes)).toBe(expected);
  });
});

describe('formatMeetingDate', () => {
  it('MEET-R15: a date is written in French with its time, in the zone given', () => {
    const text = formatMeetingDate('2026-03-03T09:00:00Z', 'UTC');

    expect(text).toContain('3 mars 2026');
    expect(text).toContain('09:00');
  });
});
