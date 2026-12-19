import { randomUUID } from 'node:crypto';
import { ProblemError } from '../../core/problem-details/problem-details.js';
import { ShareUserIdPipe } from './share-user-id.js';

describe('ShareUserIdPipe', () => {
  it('MEET-R13: ShareUserIdPipe returns a UUID as it is', () => {
    const identifier = randomUUID();

    expect(new ShareUserIdPipe().transform(identifier)).toBe(identifier);
  });

  it.each([
    ['text that is not a UUID', 'not-a-uuid'],
    ['an empty text', ''],
    ['a number', 42],
    ['undefined', undefined],
  ])(
    'MEET-R13: ShareUserIdPipe throws a not_found problem for %s',
    (_label, value) => {
      const transformValue = () => new ShareUserIdPipe().transform(value);

      expect(transformValue).toThrow(ProblemError);
      expect(transformValue).toThrow(
        expect.objectContaining({ code: 'not_found' }),
      );
    },
  );
});
