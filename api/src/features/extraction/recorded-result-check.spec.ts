import type {
  ExtractorOutput,
  ExtractorOutputItem,
} from '../../platform/extraction-output/extractor-output.js';
import { planExtractedItems } from './extracted-items.js';
import type { MeetingPeople } from './owner-resolution.js';
import {
  checkRecordedResultTurns,
  describeRecordedResultProblem,
} from './recorded-result-check.js';

const MARKED_TEXT = 'MARKED-TEXT-4c1e';
const MARKED_OWNER = 'MARKED-OWNER-4c1e';
const TURN_INDEXES: ReadonlySet<number> = new Set([0, 1, 2, 3, 4]);

const people: MeetingPeople = {
  meetingOwner: { userId: 'user-meeting-owner' },
  participants: [],
  externalParticipants: [],
};

function actionOf(sourceTurns: readonly number[]): ExtractorOutputItem {
  return {
    type: 'action',
    text: MARKED_TEXT,
    owner: MARKED_OWNER,
    dueText: null,
    dueDate: null,
    sourceTurns,
  };
}

function decisionOf(sourceTurns: readonly number[]): ExtractorOutputItem {
  return {
    type: 'decision',
    text: MARKED_TEXT,
    owner: MARKED_OWNER,
    sourceTurns,
  };
}

function outputOf(items: readonly ExtractorOutputItem[]): ExtractorOutput {
  return { formatVersion: 1, items };
}

describe('checkRecordedResultTurns', () => {
  it('EXT-R20: the check counts the actions and decisions and finds no problem when every item cites turns of the transcript', () => {
    const check = checkRecordedResultTurns(
      outputOf([
        actionOf([1]),
        decisionOf([2, 3]),
        actionOf([0, 4]),
        actionOf([3]),
      ]),
      TURN_INDEXES,
    );

    expect(check).toEqual({ actionCount: 3, decisionCount: 1, problems: [] });
  });

  it('EXT-R20: the check reports an item that cites no turn', () => {
    const check = checkRecordedResultTurns(
      outputOf([actionOf([1]), decisionOf([]), actionOf([2])]),
      TURN_INDEXES,
    );

    expect(check.problems).toEqual([
      { itemPosition: 1, reason: 'cites_no_turn' },
    ]);
  });

  it('EXT-R20: the check reports each unknown turn of an item once', () => {
    const check = checkRecordedResultTurns(
      outputOf([
        actionOf([1]),
        actionOf([57, 3, 57, -1, 99, 99]),
        decisionOf([2]),
        decisionOf([8, 1]),
      ]),
      TURN_INDEXES,
    );

    expect(check.problems).toEqual([
      { itemPosition: 1, reason: 'unknown_turn', turnIndex: -1 },
      { itemPosition: 1, reason: 'unknown_turn', turnIndex: 57 },
      { itemPosition: 1, reason: 'unknown_turn', turnIndex: 99 },
      { itemPosition: 3, reason: 'unknown_turn', turnIndex: 8 },
    ]);
  });

  it('EXT-R20: the check agrees with the extraction on which items are dropped', () => {
    const outputs = [
      outputOf([]),
      outputOf([actionOf([1]), decisionOf([4])]),
      outputOf([actionOf([]), decisionOf([]), actionOf([2])]),
      outputOf([actionOf([1, 9999]), decisionOf([0, 0, 3]), actionOf([-1])]),
      outputOf([
        decisionOf([5]),
        actionOf([4, 5]),
        actionOf([]),
        decisionOf([1, 2, 3, 4]),
      ]),
    ];

    for (const output of outputs) {
      const check = checkRecordedResultTurns(output, TURN_INDEXES);
      const problemPositions = [
        ...new Set(check.problems.map((problem) => problem.itemPosition)),
      ];
      const droppedPositions = output.items.flatMap((item, position) =>
        planExtractedItems(outputOf([item]), TURN_INDEXES, people)
          .droppedItems === 1
          ? [position]
          : [],
      );

      expect(problemPositions).toEqual(droppedPositions);
      expect(
        planExtractedItems(output, TURN_INDEXES, people).droppedItems,
      ).toBe(droppedPositions.length);
    }
  });
});

describe('describeRecordedResultProblem', () => {
  it('EXT-R20: a problem is described by its position and turn, never its text', () => {
    const check = checkRecordedResultTurns(
      outputOf([actionOf([]), decisionOf([57])]),
      TURN_INDEXES,
    );

    const descriptions = check.problems.map(describeRecordedResultProblem);

    expect(descriptions).toEqual([
      'items[0].sourceTurns: cites no turn',
      'items[1].sourceTurns: turn 57 is not in the transcript',
    ]);
    expect(descriptions.join('\n')).not.toContain(MARKED_TEXT);
    expect(descriptions.join('\n')).not.toContain(MARKED_OWNER);
    expect(JSON.stringify(check)).not.toContain(MARKED_TEXT);
    expect(JSON.stringify(check)).not.toContain(MARKED_OWNER);
  });
});
