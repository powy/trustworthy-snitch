import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { messages } from '@/messages/fr';
import {
  ACTION_STATUSES,
  OTHER_OWNER_CHOICE,
  actionStatusLabelOf,
  actionStatusOfValue,
  type ActionStatus,
  dueLabelOf,
  itemEditPlanOf,
  itemMarksOf,
  originLabelOf,
  ownerChoiceValueOf,
  ownerChoicesOf,
  sourceTurnsOf,
  splitItemsByType,
  type TranscriptTurn,
  visibleItemsOf,
} from './meeting-items';
import { useColleagues, useMeetingItems, useUpdateItem } from './queries';

type ExternalParticipant = Readonly<{ id: string; name: string }>;

type MeetingItemsListProps = Readonly<{
  meetingId: string;
  extractionVersion: string;
  externalParticipants: readonly ExternalParticipant[];
  turns: readonly TranscriptTurn[];
  onSelectSourceTurn: (turnIndex: number) => void;
}>;

// Nothing is shown while the meeting has no item.
export function MeetingItemsList({
  meetingId,
  extractionVersion,
  externalParticipants,
  turns,
  onSelectSourceTurn,
}: MeetingItemsListProps) {
  const items = useMeetingItems(meetingId, extractionVersion);
  const [showRejected, setShowRejected] = useState(false);

  if (items.isError) {
    return <p role="alert">{messages.common.loadError}</p>;
  }
  if (items.data === undefined || items.data.length === 0) {
    return null;
  }
  const { actions, decisions } = splitItemsByType(
    visibleItemsOf(items.data, showRejected),
  );
  const rowContext = {
    meetingId,
    turns,
    externalParticipants,
    onSelectSourceTurn,
  };
  return (
    <div className="space-y-4">
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={showRejected}
          onChange={(event) => setShowRejected(event.target.checked)}
        />
        {messages.items.showRejected}
      </label>
      <ItemsBlock
        title={messages.items.actions}
        emptyText={messages.items.noActions}
        items={actions}
        rowContext={rowContext}
        withDueDate
      />
      <ItemsBlock
        title={messages.items.decisions}
        emptyText={messages.items.noDecisions}
        items={decisions}
        rowContext={rowContext}
        withDueDate={false}
      />
    </div>
  );
}

type ListedItem = NonNullable<
  ReturnType<typeof useMeetingItems>['data']
>[number];

type ItemRowContext = Readonly<{
  meetingId: string;
  turns: readonly TranscriptTurn[];
  externalParticipants: readonly ExternalParticipant[];
  onSelectSourceTurn: (turnIndex: number) => void;
}>;

type ItemsBlockProps = Readonly<{
  title: string;
  emptyText: string;
  items: readonly ListedItem[];
  rowContext: ItemRowContext;
  withDueDate: boolean;
}>;

function ItemsBlock({
  title,
  emptyText,
  items,
  rowContext,
  withDueDate,
}: ItemsBlockProps) {
  return (
    <div className="space-y-1">
      <h3 className="font-semibold">{title}</h3>
      {items.length === 0 ? (
        <p className="text-muted-foreground">{emptyText}</p>
      ) : (
        <ul aria-label={title} className="space-y-2">
          {items.map((item) => (
            <ItemRow
              key={item.id}
              item={item}
              rowContext={rowContext}
              withDueDate={withDueDate}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

type ItemRowProps = Readonly<{
  item: ListedItem;
  rowContext: ItemRowContext;
  withDueDate: boolean;
}>;

function ItemRow({ item, rowContext, withDueDate }: ItemRowProps) {
  const [isEditing, setIsEditing] = useState(false);
  const updateItem = useUpdateItem(rowContext.meetingId);

  function review(reviewState: 'validated' | 'rejected') {
    updateItem.mutate({ itemId: item.id, body: { reviewState } });
  }

  return (
    <li className="space-y-1">
      <p>{item.text}</p>
      <p className="text-sm text-muted-foreground">
        {messages.items.owner} {item.owner.name}
        {withDueDate
          ? ` · ${messages.items.dueDate} ${dueLabelOf(item)}`
          : null}
        {item.actionStatus === null
          ? null
          : ` · ${messages.items.status} ${actionStatusLabelOf(item.actionStatus)}`}
      </p>
      <p className="text-sm">
        {itemMarksOf(item).map((mark) => (
          <span key={mark} className="mr-2 rounded-md border px-1">
            {mark}
          </span>
        ))}
        <span className="text-muted-foreground">{originLabelOf(item)}</span>
      </p>
      <SourceTurns
        sourceTurns={sourceTurnsOf(item, rowContext.turns)}
        onSelectSourceTurn={rowContext.onSelectSourceTurn}
      />
      {isEditing ? (
        <EditItemForm
          item={item}
          externalParticipants={rowContext.externalParticipants}
          updateItem={updateItem}
          onDone={() => setIsEditing(false)}
        />
      ) : (
        <div className="flex gap-1">
          {item.reviewState === 'validated' ? null : (
            <Button type="button" size="xs" onClick={() => review('validated')}>
              {messages.items.validate}
            </Button>
          )}
          {item.reviewState === 'rejected' ? null : (
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() => review('rejected')}
            >
              {messages.items.reject}
            </Button>
          )}
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={() => setIsEditing(true)}
          >
            {messages.items.edit}
          </Button>
        </div>
      )}
      {updateItem.isError ? (
        <p role="alert">{messages.items.saveError}</p>
      ) : null}
    </li>
  );
}

type EditItemFormProps = Readonly<{
  item: ListedItem;
  externalParticipants: readonly ExternalParticipant[];
  updateItem: ReturnType<typeof useUpdateItem>;
  onDone: () => void;
}>;

// ITEM-R18: the text and the owner of an item. What is sent is decided by
// itemEditPlanOf.
function EditItemForm({
  item,
  externalParticipants,
  updateItem,
  onDone,
}: EditItemFormProps) {
  const colleagues = useColleagues();
  const [text, setText] = useState(item.text);
  const [choice, setChoice] = useState(ownerChoiceValueOf(item.owner));
  const [otherName, setOtherName] = useState(
    item.owner.kind === 'name' ? item.owner.name : '',
  );
  const [dueText, setDueText] = useState(item.dueText ?? '');
  const [dueDate, setDueDate] = useState(item.dueDate ?? '');
  const [actionStatus, setActionStatus] = useState<ActionStatus>(
    item.actionStatus ?? 'open',
  );
  const choices = ownerChoicesOf(colleagues.data ?? [], externalParticipants);
  const plan = itemEditPlanOf(item, {
    text,
    choice,
    otherName,
    dueText,
    dueDate,
    actionStatus,
  });

  function save() {
    if (plan.kind === 'unchanged') {
      onDone();
    }
    if (plan.kind === 'changes') {
      updateItem.mutate(
        { itemId: item.id, body: plan.body },
        { onSuccess: onDone },
      );
    }
  }

  return (
    <form
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <label className="block">
        {messages.items.textLabel}
        <textarea
          className="block w-full rounded-md border p-1"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      <label className="block">
        {messages.items.ownerLabel}
        <select
          disabled={colleagues.isPending}
          className="block rounded-md border p-1"
          value={choice}
          onChange={(event) => setChoice(event.target.value)}
        >
          <optgroup label={messages.items.colleagues}>
            {choices.colleagues.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </optgroup>
          {choices.externalParticipants.length > 0 ? (
            <optgroup label={messages.items.externalParticipants}>
              {choices.externalParticipants.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </optgroup>
          ) : null}
          <option value={OTHER_OWNER_CHOICE}>{messages.items.otherName}</option>
        </select>
      </label>
      {colleagues.isError ? (
        <p role="alert">{messages.common.loadError}</p>
      ) : null}
      {choice === OTHER_OWNER_CHOICE ? (
        <label className="block">
          {messages.items.otherNameLabel}
          <input
            type="text"
            className="block rounded-md border p-1"
            value={otherName}
            onChange={(event) => setOtherName(event.target.value)}
          />
        </label>
      ) : null}
      {item.type === 'action' ? (
        <>
          <label className="block">
            {messages.items.dueTextLabel}
            <input
              type="text"
              className="block rounded-md border p-1"
              value={dueText}
              onChange={(event) => setDueText(event.target.value)}
            />
          </label>
          <label className="block">
            {messages.items.dueDateLabel}
            <input
              type="date"
              className="block rounded-md border p-1"
              value={dueDate}
              onChange={(event) => setDueDate(event.target.value)}
            />
          </label>
          <label className="block">
            {messages.items.statusLabel}
            <select
              className="block rounded-md border p-1"
              value={actionStatus}
              onChange={(event) =>
                setActionStatus(actionStatusOfValue(event.target.value))
              }
            >
              {ACTION_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {actionStatusLabelOf(status)}
                </option>
              ))}
            </select>
          </label>
        </>
      ) : null}
      <div className="flex gap-1">
        <Button
          type="submit"
          size="xs"
          disabled={plan.kind === 'invalid' || updateItem.isPending}
        >
          {messages.items.save}
        </Button>
        <Button type="button" size="xs" variant="outline" onClick={onDone}>
          {messages.items.cancel}
        </Button>
      </div>
    </form>
  );
}

type SourceTurnsProps = Readonly<{
  sourceTurns: ReturnType<typeof sourceTurnsOf>;
  onSelectSourceTurn: (turnIndex: number) => void;
}>;

// ITEM-R14: one button per transcript line the item cites.
function SourceTurns({ sourceTurns, onSelectSourceTurn }: SourceTurnsProps) {
  if (sourceTurns.length === 0) {
    return null;
  }
  return (
    <div
      role="group"
      aria-label={messages.items.sources}
      className="flex flex-wrap items-center gap-1"
    >
      <span className="text-sm text-muted-foreground" aria-hidden="true">
        {messages.items.sources}
      </span>
      {sourceTurns.map((sourceTurn) => (
        <Button
          key={sourceTurn.index}
          type="button"
          variant="outline"
          size="xs"
          onClick={() => onSelectSourceTurn(sourceTurn.index)}
        >
          {sourceTurn.label}
        </Button>
      ))}
    </div>
  );
}
