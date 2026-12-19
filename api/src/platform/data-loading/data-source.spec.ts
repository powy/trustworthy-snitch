import { chooseDataSource, chooseDemoLoadStep } from './data-source.js';

describe('chooseDataSource', () => {
  it('BASE-R3: chooseDataSource picks the data folder only when it holds organizations.json', () => {
    expect(chooseDataSource(true)).toBe('data');
    expect(chooseDataSource(false)).toBe('sample');
  });
});

describe('chooseDemoLoadStep', () => {
  it('BASE-Q1: chooseDemoLoadStep seeds an empty database, resets when the source changed, else does nothing', () => {
    expect(chooseDemoLoadStep(null, 'sample')).toBe('seed');
    expect(chooseDemoLoadStep(null, 'data')).toBe('seed');
    expect(chooseDemoLoadStep('sample', 'sample')).toBe('none');
    expect(chooseDemoLoadStep('data', 'data')).toBe('none');
    expect(chooseDemoLoadStep('sample', 'data')).toBe('reset');
    expect(chooseDemoLoadStep('data', 'sample')).toBe('reset');
  });
});
