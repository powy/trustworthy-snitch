import type {
  ExtractorOutput,
  ExtractorOutputItem,
} from '../../platform/extraction-output/extractor-output.js';
import { resolveItemOwner } from './owner-resolution.js';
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

// The rule of EXT-R11, shared with the check of a recorded result (EXT-R20).
export function citesOnlyKnownTurns(
  item: ExtractorOutputItem,
  transcriptTurnIndexes: ReadonlySet<number>,
): boolean {
  return (
    item.sourceTurns.length > 0 &&
    item.sourceTurns.every((turnIndex) => transcriptTurnIndexes.has(turnIndex))
  );
}

function uniqueAscending(turnIndexes: readonly number[]): number[] {
  return [...new Set(turnIndexes)].sort((first, second) => first - second);
}

function plannedItemOf(
  item: ExtractorOutputItem,
  people: MeetingPeople,
): PlannedItem {
  const common = {
    text: item.text,
    owner: resolveItemOwner(item.owner, people),
    reviewState: 'proposed',
    origin: 'machine',
    sourceTurns: uniqueAscending(item.sourceTurns),
  } as const;
  if (item.type === 'action') {
    return {
      ...common,
      type: 'action',
      dueText: item.dueText,
      dueDate: item.dueDate,
      actionStatus: 'open',
    };
  }
  return {
    ...common,
    type: 'decision',
    dueText: null,
    dueDate: null,
    actionStatus: null,
  };
}

// EXT-R11, EXT-R12, EXT-R14: an item whose sourceTurns is empty, or cites an
// index that is not in transcriptTurnIndexes, is dropped and counted. Every
// other item is proposed and of machine origin, an action is open, a decision
// has no status and no due date.
export function planExtractedItems(
  output: ExtractorOutput,
  transcriptTurnIndexes: ReadonlySet<number>,
  people: MeetingPeople,
): Readonly<{ items: readonly PlannedItem[]; droppedItems: number }> {
  const keptItems = output.items.filter((item) =>
    citesOnlyKnownTurns(item, transcriptTurnIndexes),
  );
  return {
    items: keptItems.map((item) => plannedItemOf(item, people)),
    droppedItems: output.items.length - keptItems.length,
  };
}
