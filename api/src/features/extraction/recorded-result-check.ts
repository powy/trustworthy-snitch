import type {
  ExtractorOutput,
  ExtractorOutputItem,
} from '../../platform/extraction-output/extractor-output.js';
import { citesOnlyKnownTurns } from './extracted-items.js';

export type RecordedResultProblem =
  | Readonly<{ itemPosition: number; reason: 'cites_no_turn' }>
  | Readonly<{
      itemPosition: number;
      reason: 'unknown_turn';
      turnIndex: number;
    }>;

export type RecordedResultCheck = Readonly<{
  actionCount: number;
  decisionCount: number;
  // Ordered by item position, then turn index ascending.
  problems: readonly RecordedResultProblem[];
}>;

function problemsOfItem(
  item: ExtractorOutputItem,
  itemPosition: number,
  transcriptTurnIndexes: ReadonlySet<number>,
): readonly RecordedResultProblem[] {
  if (citesOnlyKnownTurns(item, transcriptTurnIndexes)) {
    return [];
  }
  if (item.sourceTurns.length === 0) {
    return [{ itemPosition, reason: 'cites_no_turn' }];
  }
  const unknownTurnIndexes = new Set(
    item.sourceTurns.filter(
      (turnIndex) => !transcriptTurnIndexes.has(turnIndex),
    ),
  );
  return [...unknownTurnIndexes]
    .sort((first, second) => first - second)
    .map((turnIndex) => ({
      itemPosition,
      reason: 'unknown_turn',
      turnIndex,
    }));
}

// EXT-R20: the items an extraction would drop (EXT-R11), with why. It shares
// the rule of planExtractedItems, so both agree on which items are dropped.
export function checkRecordedResultTurns(
  output: ExtractorOutput,
  transcriptTurnIndexes: ReadonlySet<number>,
): RecordedResultCheck {
  return {
    actionCount: output.items.filter((item) => item.type === 'action').length,
    decisionCount: output.items.filter((item) => item.type === 'decision')
      .length,
    problems: output.items.flatMap((item, itemPosition) =>
      problemsOfItem(item, itemPosition, transcriptTurnIndexes),
    ),
  };
}

// Never an item text or an owner.
export function describeRecordedResultProblem(
  problem: RecordedResultProblem,
): string {
  const where = `items[${problem.itemPosition}].sourceTurns`;
  switch (problem.reason) {
    case 'cites_no_turn':
      return `${where}: cites no turn`;
    case 'unknown_turn':
      return `${where}: turn ${problem.turnIndex} is not in the transcript`;
  }
}
