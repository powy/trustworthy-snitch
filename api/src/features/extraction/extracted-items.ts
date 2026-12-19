import type { ExtractorOutput } from '../../platform/extraction-output/extractor-output.js';
import type { MeetingPeople, ResolvedOwner } from './owner-resolution.js';

export type PlannedItem = Readonly<{
  type: 'action' | 'decision';
  text: string;
  owner: ResolvedOwner;
  dueText: string | null;
  dueDate: string | null;
  actionStatus: 'open' | null;
  reviewState: 'proposed';
  origin: 'machine';
  // Deduplicated, ascending.
  sourceTurns: readonly number[];
}>;

// EXT-R11, EXT-R12, EXT-R14: an item whose sourceTurns is empty, or cites an
// index that is not in transcriptTurnIndexes, is dropped and counted. Every
// other item is proposed and of machine origin, an action is open, a decision
// has no status and no due date.
export function planExtractedItems(
  _output: ExtractorOutput,
  _transcriptTurnIndexes: ReadonlySet<number>,
  _people: MeetingPeople,
): Readonly<{ items: readonly PlannedItem[]; droppedItems: number }> {
  throw new Error('not implemented');
}
