import { describeUnexpectedFailure } from './run-command.js';

const MARKED_VALUE = 'MARKED-VALUE-2c9d';

function errorNamed(name: string, message: string, cause?: unknown): Error {
  const error = new Error(message, { cause });
  error.name = name;
  return error;
}

describe('describeUnexpectedFailure', () => {
  it('describeUnexpectedFailure gives the name and the code of an error', () => {
    const refused = Object.assign(errorNamed('Error', MARKED_VALUE), {
      code: 'ECONNREFUSED',
    });

    expect(describeUnexpectedFailure(refused)).toBe('Error (ECONNREFUSED)');
  });

  it('describeUnexpectedFailure gives the code carried by the cause of a wrapped error', () => {
    const databaseError = Object.assign(errorNamed('error', MARKED_VALUE), {
      code: '42P01',
    });
    const wrapper = errorNamed(
      'DrizzleQueryError',
      MARKED_VALUE,
      databaseError,
    );

    expect(describeUnexpectedFailure(wrapper)).toBe(
      'DrizzleQueryError (42P01)',
    );
  });

  it('describeUnexpectedFailure gives the first code along a chain of causes', () => {
    const deepest = Object.assign(errorNamed('Error', MARKED_VALUE), {
      code: 'ECONNREFUSED',
    });
    const middle = errorNamed('AggregateError', MARKED_VALUE, deepest);
    const wrapper = errorNamed('DrizzleQueryError', MARKED_VALUE, middle);

    expect(describeUnexpectedFailure(wrapper)).toBe(
      'DrizzleQueryError (ECONNREFUSED)',
    );
  });

  it('describeUnexpectedFailure gives the name alone when no error of the chain has a code', () => {
    const wrapper = errorNamed(
      'DrizzleQueryError',
      MARKED_VALUE,
      errorNamed('Error', MARKED_VALUE),
    );

    expect(describeUnexpectedFailure(wrapper)).toBe('DrizzleQueryError');
  });

  it('describeUnexpectedFailure gives the name alone, and ends, when the causes loop on themselves', () => {
    const first = errorNamed('DrizzleQueryError', MARKED_VALUE);
    const second = errorNamed('Error', MARKED_VALUE, first);
    first.cause = second;

    expect(describeUnexpectedFailure(first)).toBe('DrizzleQueryError');
  });

  it('describeUnexpectedFailure never gives a message, and ignores a code that is not a text', () => {
    const databaseError = Object.assign(errorNamed('error', MARKED_VALUE), {
      code: { detail: MARKED_VALUE },
    });
    const wrapper = errorNamed(
      'DrizzleQueryError',
      MARKED_VALUE,
      databaseError,
    );

    expect(describeUnexpectedFailure(wrapper)).toBe('DrizzleQueryError');
  });

  it('describeUnexpectedFailure says "unknown failure" for a thrown value that is not an error', () => {
    expect(describeUnexpectedFailure(MARKED_VALUE)).toBe('unknown failure');
  });
});
