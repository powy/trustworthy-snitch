import { CommandUsageError, parseSingleArgument } from './command-arguments.js';

const USAGE = 'extraction:prompt <meeting source id>';

function messageOfRefusal(args: readonly string[]): unknown {
  try {
    parseSingleArgument(args, USAGE);
  } catch (error) {
    return error;
  }
  return null;
}

describe('parseSingleArgument', () => {
  it('EXT-R20: the command takes exactly one argument', () => {
    expect(parseSingleArgument(['meeting-test-one'], USAGE)).toBe(
      'meeting-test-one',
    );
    expect(parseSingleArgument(['x'.repeat(500)], USAGE)).toBe('x'.repeat(500));

    const refused: readonly (readonly string[])[] = [
      [],
      ['one', 'two'],
      [''],
      ['x'.repeat(501)],
      ['meeting\u0000test'],
    ];
    for (const args of refused) {
      const error = messageOfRefusal(args);
      expect(error).toBeInstanceOf(CommandUsageError);
      expect(error).toHaveProperty('message', `Usage: ${USAGE}`);
    }
  });
});
