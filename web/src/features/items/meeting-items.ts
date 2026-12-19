// Relative imports: the browser journeys load this file without the "@/" alias.
import type { MeetingItemResponse } from '../../lib/api/types.gen.ts';

type ListedItem = Readonly<Pick<MeetingItemResponse, 'type'>>;

// EXT-R26: actions and decisions apart, each in the order received.
export function splitItemsByType<Item extends ListedItem>(
  _items: readonly Item[],
): Readonly<{ actions: Item[]; decisions: Item[] }> {
  throw new Error('not implemented');
}

// EXT-R26: the due date of an action: "6 mars 2026" (French long date of the
// calendar date, whatever the browser's zone); with dueText too: "6 mars 2026
// (d’ici vendredi)"; dueText alone: the dueText; neither: messages.items.noDueDate.
export function dueLabelOf(
  _item: Readonly<{ dueDate: string | null; dueText: string | null }>,
): string {
  throw new Error('not implemented');
}
