// Relative imports: the browser journeys load this file without the "@/" alias.
import { messages } from '../../messages/fr.ts';
import { formatTurnTime } from '../../lib/format-turn-time.ts';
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

// ITEM-R15: the words of a review state, the same on every page that shows an
// item.
export function reviewStateLabelOf(
  reviewState: MeetingItemResponse['reviewState'],
): string {
  const labels = {
    proposed: messages.items.toValidate,
    validated: messages.items.validated,
    rejected: messages.items.rejected,
  } as const;
  return labels[reviewState];
}

// ITEM-R7, ITEM-R17: validating is offered until the item is validated, and
// again while it carries the "newer extraction" mark, which only a validation
// clears.
export function canValidate(
  item: Readonly<Pick<MeetingItemResponse, 'reviewState' | 'newerExtraction'>>,
): boolean {
  return item.reviewState !== 'validated' || item.newerExtraction;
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
  return [
    reviewStateLabelOf(item.reviewState),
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

// The part of a transcript turn the items need to label a source.
export type TranscriptTurn = Readonly<
  Pick<TranscriptTurnResponse, 'index' | 'speaker' | 'startSeconds'>
>;

export type SourceTurn = Readonly<{ index: number; label: string }>;

// ITEM-R14: the turns of the transcript an item cites, in the item's order,
// each with the label "speaker (time)". A cited index absent from the turns is
// left out.
export function sourceTurnsOf(
  item: Readonly<Pick<MeetingItemResponse, 'sourceTurns'>>,
  turns: readonly TranscriptTurn[],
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
  colleagues: readonly NamedPerson[],
  externalParticipants: readonly NamedPerson[],
): Readonly<{
  colleagues: OwnerChoice[];
  externalParticipants: OwnerChoice[];
}> {
  return {
    colleagues: colleagues.map((colleague) => ({
      value: `user:${colleague.id}`,
      label: colleague.name,
    })),
    externalParticipants: externalParticipants.map((participant) => ({
      value: `external:${participant.id}`,
      label: participant.name,
    })),
  };
}

export type OwnerRequestBody =
  | Readonly<{ userId: string }>
  | Readonly<{ externalParticipantId: string }>
  | Readonly<{ name: string }>;

// ITEM-R18: the owner of the PATCH body for the value chosen in the select:
// "user:<id>" gives { userId }, "external:<id>" { externalParticipantId },
// "other" { name: otherName trimmed }, or null when the other name is blank.
const USER_CHOICE_PREFIX = 'user:';
const EXTERNAL_CHOICE_PREFIX = 'external:';
export const OTHER_OWNER_CHOICE = 'other';

export function ownerRequestOf(
  choiceValue: string,
  otherName: string,
): OwnerRequestBody | null {
  if (choiceValue.startsWith(USER_CHOICE_PREFIX)) {
    return { userId: choiceValue.slice(USER_CHOICE_PREFIX.length) };
  }
  if (choiceValue.startsWith(EXTERNAL_CHOICE_PREFIX)) {
    return {
      externalParticipantId: choiceValue.slice(EXTERNAL_CHOICE_PREFIX.length),
    };
  }
  const name = otherName.trim();
  return name === '' ? null : { name };
}

// ITEM-R18: the select's current value for the owner of an item: a user gives
// "user:<id>", an external participant "external:<id>", a name "other".
export function ownerChoiceValueOf(
  owner: Readonly<MeetingItemResponse['owner']>,
): string {
  if (owner.kind === 'user') {
    return `${USER_CHOICE_PREFIX}${owner.id}`;
  }
  if (owner.kind === 'external') {
    return `${EXTERNAL_CHOICE_PREFIX}${owner.id}`;
  }
  return OTHER_OWNER_CHOICE;
}

export type ActionStatus = 'open' | 'done' | 'dropped';

export const ACTION_STATUSES: readonly ActionStatus[] = [
  'open',
  'done',
  'dropped',
];

// ITEM-R9: the status the select holds; 'open' for a value that is none.
export function actionStatusOfValue(value: string): ActionStatus {
  return ACTION_STATUSES.find((status) => status === value) ?? 'open';
}

// ITEM-R9: the label of the status of an action.
export function actionStatusLabelOf(status: ActionStatus): string {
  return messages.items.actionStatus[status];
}

export type ItemEditForm = Readonly<{
  text: string;
  choice: string;
  otherName: string;
  // '' = none, else YYYY-MM-DD as an <input type="date"> gives.
  dueText: string;
  dueDate: string;
  actionStatus: ActionStatus;
}>;

export type ItemEditBody = Readonly<{
  text?: string;
  owner?: OwnerRequestBody;
  dueText?: string | null;
  dueDate?: string | null;
  actionStatus?: ActionStatus;
}>;

// ITEM-R20: the value of the owner select before a choice is made.
export const NEW_ITEM_NO_OWNER_CHOICE = '';

export type NewItemForm = Readonly<{
  type: 'action' | 'decision';
  text: string;
  choice: string;
  otherName: string;
  dueText: string;
  dueDate: string;
}>;

export type NewItemBody = Readonly<{
  type: 'action' | 'decision';
  text: string;
  owner: OwnerRequestBody;
  dueText?: string;
  dueDate?: string;
}>;

export type NewItemPlan =
  | Readonly<{ kind: 'invalid' }>
  | Readonly<{ kind: 'ready'; body: NewItemBody }>;

// ITEM-R20: what the add form sends: invalid when the text is blank, no owner
// is chosen, or "other" has a blank name; else the body. A decision never
// carries a deadline.
export function newItemPlanOf(form: NewItemForm): NewItemPlan {
  const text = form.text.trim();
  const owner =
    form.choice === NEW_ITEM_NO_OWNER_CHOICE
      ? null
      : ownerRequestOf(form.choice, form.otherName);
  if (text === '' || owner === null) {
    return { kind: 'invalid' };
  }
  const dueText = form.dueText.trim();
  const isAction = form.type === 'action';
  return {
    kind: 'ready',
    body: {
      type: form.type,
      text,
      owner,
      ...(isAction && dueText !== '' ? { dueText } : {}),
      ...(isAction && form.dueDate !== '' ? { dueDate: form.dueDate } : {}),
    },
  };
}

export type ItemEditPlan =
  // Blank text, or the choice "other" with a blank name.
  | Readonly<{ kind: 'invalid' }>
  // Nothing differs from the item.
  | Readonly<{ kind: 'unchanged' }>
  | Readonly<{ kind: 'changes'; body: ItemEditBody }>;

// ITEM-R5, ITEM-R18: what the edit form sends. Only what changed is sent, so a
// correction of the text alone keeps the default-owner mark. The text is
// trimmed; the owner changed when the choice differs from the item's owner
// choice, or when the choice is "other" and the trimmed name differs from the
// item's owner name.
export function itemEditPlanOf(
  item: Readonly<
    Pick<
      MeetingItemResponse,
      'type' | 'text' | 'owner' | 'dueText' | 'dueDate' | 'actionStatus'
    >
  >,
  form: ItemEditForm,
): ItemEditPlan {
  const text = form.text.trim();
  const ownerRequest = ownerRequestOf(form.choice, form.otherName);
  if (text === '' || ownerRequest === null) {
    return { kind: 'invalid' };
  }
  const isOwnerChanged =
    form.choice !== ownerChoiceValueOf(item.owner) ||
    (form.choice === OTHER_OWNER_CHOICE &&
      form.otherName.trim() !== item.owner.name);
  // An item may be stored with surrounding spaces: compare what the form
  // would send with the stored value read the same way.
  const isTextChanged = text !== item.text.trim();
  // ITEM-R8: the deadline and the status belong to an action; a decision
  // never sends them.
  const isAction = item.type === 'action';
  const dueText = form.dueText.trim() === '' ? null : form.dueText.trim();
  const dueDate = form.dueDate === '' ? null : form.dueDate;
  const storedDueText =
    item.dueText === null || item.dueText.trim() === ''
      ? null
      : item.dueText.trim();
  const isDueTextChanged = isAction && dueText !== storedDueText;
  const isDueDateChanged = isAction && dueDate !== item.dueDate;
  const isStatusChanged = isAction && form.actionStatus !== item.actionStatus;
  if (
    !isOwnerChanged &&
    !isTextChanged &&
    !isDueTextChanged &&
    !isDueDateChanged &&
    !isStatusChanged
  ) {
    return { kind: 'unchanged' };
  }
  return {
    kind: 'changes',
    body: {
      ...(isTextChanged ? { text } : {}),
      ...(isOwnerChanged ? { owner: ownerRequest } : {}),
      ...(isDueTextChanged ? { dueText } : {}),
      ...(isDueDateChanged ? { dueDate } : {}),
      ...(isStatusChanged ? { actionStatus: form.actionStatus } : {}),
    },
  };
}
