// Relative imports: the browser journeys load this file without the "@/" alias.
import { messages } from '../../messages/fr.ts';
import { formatTurnTime } from '../meetings/format.ts';
import type {
  MeetingItemResponse,
  TranscriptTurnResponse,
} from '../../lib/api/types.gen.ts';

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

type ReviewedItem = Readonly<Pick<MeetingItemResponse, 'reviewState'>>;

// ITEM-R19: the rejected items are removed unless showRejected; the order is
// kept and the list received is not changed.
export function visibleItemsOf<Item extends ReviewedItem>(
  items: readonly Item[],
  showRejected: boolean,
): Item[] {
  return showRejected
    ? [...items]
    : items.filter((item) => item.reviewState !== 'rejected');
}

// ITEM-R15, ITEM-R16, ITEM-R17: the marks of an item, in this order: its review
// state (toValidate, validated or rejected), then defaultOwner when
// ownerIsDefault, then newerExtraction when newerExtraction.
export function itemMarksOf(
  item: Readonly<
    Pick<
      MeetingItemResponse,
      'reviewState' | 'ownerIsDefault' | 'newerExtraction'
    >
  >,
): string[] {
  const reviewStateMarks = {
    proposed: messages.items.toValidate,
    validated: messages.items.validated,
    rejected: messages.items.rejected,
  } as const;
  return [
    reviewStateMarks[item.reviewState],
    ...(item.ownerIsDefault ? [messages.items.defaultOwner] : []),
    ...(item.newerExtraction ? [messages.items.newerExtraction] : []),
  ];
}

// ITEM-R15: the text of the origin of an item.
export function originLabelOf(
  item: Readonly<Pick<MeetingItemResponse, 'origin'>>,
): string {
  return messages.items.origin[item.origin];
}

export type SourceTurn = Readonly<{ index: number; label: string }>;

// ITEM-R14: the turns of the transcript an item cites, in the item's order,
// each with the label "speaker (time)". A cited index absent from the turns is
// left out.
export function sourceTurnsOf(
  item: Readonly<Pick<MeetingItemResponse, 'sourceTurns'>>,
  turns: ReadonlyArray<
    Readonly<Pick<TranscriptTurnResponse, 'index' | 'speaker' | 'startSeconds'>>
  >,
): SourceTurn[] {
  return item.sourceTurns.flatMap((index) => {
    const turn = turns.find((candidate) => candidate.index === index);
    return turn === undefined
      ? []
      : [
          {
            index,
            label: messages.items.sourceTurn(
              turn.speaker,
              formatTurnTime(turn.startSeconds),
            ),
          },
        ];
  });
}

type OwnerChoice = Readonly<{ value: string; label: string }>;
type NamedPerson = Readonly<{ id: string; name: string }>;

// ITEM-R18: the options of the owner select. Values are "user:<id>" for a
// colleague and "external:<id>" for an external participant; the label is the
// name.
export function ownerChoicesOf(
  _colleagues: readonly NamedPerson[],
  _externalParticipants: readonly NamedPerson[],
): Readonly<{
  colleagues: OwnerChoice[];
  externalParticipants: OwnerChoice[];
}> {
  throw new Error('not implemented');
}

export type OwnerRequestBody =
  | Readonly<{ userId: string }>
  | Readonly<{ externalParticipantId: string }>
  | Readonly<{ name: string }>;

// ITEM-R18: the owner of the PATCH body for the value chosen in the select:
// "user:<id>" gives { userId }, "external:<id>" { externalParticipantId },
// "other" { name: otherName trimmed }, or null when the other name is blank.
export function ownerRequestOf(
  _choiceValue: string,
  _otherName: string,
): OwnerRequestBody | null {
  throw new Error('not implemented');
}

// ITEM-R18: the select's current value for the owner of an item: a user gives
// "user:<id>", an external participant "external:<id>", a name "other".
export function ownerChoiceValueOf(
  _owner: Readonly<MeetingItemResponse['owner']>,
): string {
  throw new Error('not implemented');
}
