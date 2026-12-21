import {
  chooseDemoLoadStep,
  DataSourceArgumentError,
  parseDataSourceKind,
} from './data-source.js';

const MARKED_VALUE = 'MARKED-VALUE-51be';

describe('parseDataSourceKind', () => {
  it('BASE-R3: parseDataSourceKind accepts the two source names', () => {
    expect(parseDataSourceKind(['sample'])).toBe('sample');
    expect(parseDataSourceKind(['data'])).toBe('data');
  });

  it.each([
    ['a missing argument', []],
    ['an empty argument', ['']],
    ['an unknown name', [MARKED_VALUE]],
    ['a name in capitals', ['SAMPLE']],
    ['a name with a space', ['data ']],
    ['a second argument after a source name', ['sample', 'data']],
    ['the same source name twice', ['data', 'data']],
    ['an unknown argument after a source name', ['sample', MARKED_VALUE]],
  ])(
    'BASE-R3: parseDataSourceKind refuses %s, naming the two sources and not the argument',
    (_case, commandArguments) => {
      let failure: unknown;
      try {
        parseDataSourceKind(commandArguments);
      } catch (error) {
        failure = error;
      }

      if (!(failure instanceof DataSourceArgumentError)) {
        throw new Error('parseDataSourceKind did not throw its error');
      }
      expect(failure.message).toContain('sample');
      expect(failure.message).toContain('data');
      expect(failure.message).not.toContain(MARKED_VALUE);
    },
  );
});

describe('chooseDemoLoadStep', () => {
  it('BASE-Q1: chooseDemoLoadStep seeds an empty database, does nothing when the source is the loaded one, replaces the sample by the data', () => {
    expect(chooseDemoLoadStep(null, 'sample')).toBe('seed');
    expect(chooseDemoLoadStep(null, 'data')).toBe('seed');
    expect(chooseDemoLoadStep('sample', 'sample')).toBe('none');
    expect(chooseDemoLoadStep('data', 'data')).toBe('none');
    expect(chooseDemoLoadStep('sample', 'data')).toBe('reset');
  });

  it('BASE-Q1: chooseDemoLoadStep refuses to replace the data by the sample', () => {
    expect(chooseDemoLoadStep('data', 'sample')).toBe('refuse');
  });
});
