import type { ExtractorOutput } from '../../platform/extraction-output/extractor-output.js';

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

// EXT-R20: the items an extraction would drop (EXT-R11), with why.
export function checkRecordedResultTurns(
  output: ExtractorOutput,
  transcriptTurnIndexes: ReadonlySet<number>,
): RecordedResultCheck {
  throw new Error('not implemented');
}

// Never an item text or an owner.
export function describeRecordedResultProblem(
  problem: RecordedResultProblem,
): string {
  throw new Error('not implemented');
}
