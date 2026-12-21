import {
  describeRecordedExtraction,
  describeTurnProblems,
  recordedResultFileNameOf,
} from './record-extraction.js';

describe('recordedResultFileNameOf', () => {
  it('LLM-R11: the file name of a recorded result is the source id, or null when it cannot be a file name', () => {
    expect(recordedResultFileNameOf('meeting-a')).toBe('meeting-a.json');
    expect(recordedResultFileNameOf('a/b')).toBeNull();
    expect(recordedResultFileNameOf('a\\b')).toBeNull();
    expect(recordedResultFileNameOf('.')).toBeNull();
    expect(recordedResultFileNameOf('..')).toBeNull();
    expect(recordedResultFileNameOf('../x')).toBeNull();
    expect(recordedResultFileNameOf('a\u0000b')).toBeNull();
  });
});

describe('describeRecordedExtraction', () => {
  const recorded = {
    fileName: 'meeting-a.json',
    actionCount: 3,
    decisionCount: 1,
    turnProblems: [],
  };

  it('LLM-R11: the success line gives the file, the counts and the tokens, and nothing of the data', () => {
    const line = describeRecordedExtraction({
      ...recorded,
      usage: { inputTokens: 1234, outputTokens: 567 },
    });

    expect(line).toContain('meeting-a.json');
    expect(line).toContain('DATA_DIR/extractions');
    expect(line).toContain('3 actions');
    expect(line).toContain('1 decisions');
    expect(line).toContain('1234 input tokens');
    expect(line).toContain('567 output tokens');
    expect(line).not.toContain('\n');
    expect(describeRecordedExtraction({ ...recorded, usage: null })).toContain(
      'no token count reported',
    );
  });
});

describe('describeTurnProblems', () => {
  const recorded = {
    fileName: 'meeting-a.json',
    actionCount: 1,
    decisionCount: 0,
    usage: null,
  };

  it('LLM-R11: the warning names each item an extraction would drop, and there is none without a problem', () => {
    const warning = describeTurnProblems({
      ...recorded,
      turnProblems: [
        { itemPosition: 0, reason: 'unknown_turn', turnIndex: 412 },
      ],
    });

    expect(warning).toBe(
      'Warning: meeting-a.json was written, but an extraction would drop these items:\nitems[0].sourceTurns: turn 412 is not in the transcript',
    );
    expect(describeTurnProblems({ ...recorded, turnProblems: [] })).toBeNull();
  });
});
