// Relative imports: the browser journeys load this file without the "@/" alias.
import { messages } from '../../messages/fr.ts';
import type { MeetingItemResponse } from '../../lib/api/types.gen.ts';

type ListedItem = Readonly<Pick<MeetingItemResponse, 'type'>>;

// EXT-R26: actions and decisions apart, each in the order received.
export function splitItemsByType<Item extends ListedItem>(
  items: readonly Item[],
): Readonly<{ actions: Item[]; decisions: Item[] }> {
  return {
    actions: items.filter((item) => item.type === 'action'),
    decisions: items.filter((item) => item.type === 'decision'),
  };
}

// The due date is a calendar date: formatted in UTC, so no zone shifts it.
const dueDateFormat = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'long',
  timeZone: 'UTC',
});

// EXT-R26: the due date of an action: "6 mars 2026" (French long date of the
// calendar date, whatever the browser's zone); with dueText too: "6 mars 2026
// (d’ici vendredi)"; dueText alone: the dueText; neither: messages.items.noDueDate.
export function dueLabelOf(
  item: Readonly<{ dueDate: string | null; dueText: string | null }>,
): string {
  if (item.dueDate === null) {
    return item.dueText ?? messages.items.noDueDate;
  }
  const date = dueDateFormat.format(new Date(`${item.dueDate}T00:00:00Z`));
  return item.dueText === null ? date : `${date} (${item.dueText})`;
}
