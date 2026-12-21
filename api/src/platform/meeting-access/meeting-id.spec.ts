import { randomUUID } from 'node:crypto';
import { ProblemError } from '../../core/problem-details/problem-details.js';
import { MeetingIdPipe, parseMeetingId } from './meeting-id.js';

describe('parseMeetingId', () => {
  it('MEET-R5: parseMeetingId returns a UUID as it is', () => {
    const identifier = randomUUID();

    expect(parseMeetingId(identifier)).toBe(identifier);
  });

  it.each([
    ['text that is not a UUID', 'not-a-uuid'],
    ['an empty text', ''],
    ['a number', 42],
    ['undefined', undefined],
  ])('MEET-R5: parseMeetingId refuses %s', (_label, value) => {
    expect(parseMeetingId(value)).toBeNull();
  });
});

describe('MeetingIdPipe', () => {
  it('MEET-R5: MeetingIdPipe returns a UUID', () => {
    const identifier = randomUUID();

    expect(new MeetingIdPipe().transform(identifier)).toBe(identifier);
  });

  it('MEET-R5: MeetingIdPipe throws a not_found problem for a value that is not a UUID', () => {
    const transformNotAUuid = () => new MeetingIdPipe().transform('not-a-uuid');

    expect(transformNotAUuid).toThrow(ProblemError);
    expect(transformNotAUuid).toThrow(
      expect.objectContaining({ code: 'not_found' }),
    );
  });
});
