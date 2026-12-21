import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { messages } from '@/messages/fr';
import {
  ACTION_STATUSES,
  NEW_ITEM_NO_OWNER_CHOICE,
  OTHER_OWNER_CHOICE,
  actionStatusLabelOf,
  actionStatusOfValue,
  type ActionStatus,
  canValidate,
  dueLabelOf,
  itemEditPlanOf,
  itemMarksOf,
  newItemPlanOf,
  originLabelOf,
  ownerChoiceValueOf,
  ownerChoicesOf,
  sourceTurnsOf,
  splitItemsByType,
  type TranscriptTurn,
  visibleItemsOf,
} from './meeting-items';
import { ItemSharing } from './item-sharing';
import {
  useColleagues,
  useCreateItem,
  useMeetingItems,
  useUpdateItem,
} from './queries';

type ExternalParticipant = Readonly<{ id: string; name: string }>;

type MeetingItemsListProps = Readonly<{
  meetingId: string;
  currentUserId: string;
  extractionVersion: string;
  externalParticipants: readonly ExternalParticipant[];
  turns: readonly TranscriptTurn[];
  onSelectSourceTurn: (turnIndex: number) => void;
}>;

// While the meeting has no item, only the control to add one is shown: the
// lists and the checkbox are hidden.
export function MeetingItemsList({
  meetingId,
  currentUserId,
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
  if (items.data === undefined) {
    return null;
  }
  const addItem = (
    <AddItem
      meetingId={meetingId}
      externalParticipants={externalParticipants}
    />
  );
  // The lists and the checkbox stay hidden while the meeting has no item.
  if (items.data.length === 0) {
    return addItem;
  }
  const { actions, decisions } = splitItemsByType(
    visibleItemsOf(items.data, showRejected),
  );
  const rowContext = {
    meetingId,
    currentUserId,
    turns,
    externalParticipants,
    onSelectSourceTurn,
  };
  return (
    <div className="space-y-4">
      {addItem}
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
  currentUserId: string;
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
          {canValidate(item) ? (
            <Button type="button" size="xs" onClick={() => review('validated')}>
              {messages.items.validate}
            </Button>
          ) : null}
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
      <ItemSharing itemId={item.id} currentUserId={rowContext.currentUserId} />
    </li>
  );
}

type EditItemFormProps = Readonly<{
  item: ListedItem;
  externalParticipants: readonly ExternalParticipant[];
  updateItem: ReturnType<typeof useUpdateItem>;
  onDone: () => void;
}>;

// ITEM-R18: the text and the owner of an item, and the deadline and the status
// of an action. What is sent is decided by itemEditPlanOf.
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
          maxLength={2000}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      <OwnerSelect
        colleagues={colleagues}
        externalParticipants={externalParticipants}
        choice={choice}
        otherName={otherName}
        onChoiceChange={setChoice}
        onOtherNameChange={setOtherName}
      />
      {item.type === 'action' ? (
        <>
          <DeadlineFields
            dueText={dueText}
            dueDate={dueDate}
            onDueTextChange={setDueText}
            onDueDateChange={setDueDate}
          />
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

type OwnerSelectProps = Readonly<{
  colleagues: ReturnType<typeof useColleagues>;
  externalParticipants: readonly ExternalParticipant[];
  choice: string;
  otherName: string;
  // A first option with the value NEW_ITEM_NO_OWNER_CHOICE, when given.
  placeholder?: string;
  onChoiceChange: (choice: string) => void;
  onOtherNameChange: (otherName: string) => void;
}>;

// ITEM-R18, ITEM-R20: the owner choice, and the name field of the choice
// "other". Shared by the edit form and the add form.
function OwnerSelect({
  colleagues,
  externalParticipants,
  choice,
  otherName,
  placeholder,
  onChoiceChange,
  onOtherNameChange,
}: OwnerSelectProps) {
  const choices = ownerChoicesOf(colleagues.data ?? [], externalParticipants);
  return (
    <>
      <label className="block">
        {messages.items.ownerLabel}
        <select
          disabled={colleagues.isPending}
          className="block rounded-md border p-1"
          value={choice}
          onChange={(event) => onChoiceChange(event.target.value)}
        >
          {placeholder === undefined ? null : (
            <option value={NEW_ITEM_NO_OWNER_CHOICE}>{placeholder}</option>
          )}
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
            maxLength={200}
            value={otherName}
            onChange={(event) => onOtherNameChange(event.target.value)}
          />
        </label>
      ) : null}
    </>
  );
}

type DeadlineFieldsProps = Readonly<{
  dueText: string;
  dueDate: string;
  onDueTextChange: (dueText: string) => void;
  onDueDateChange: (dueDate: string) => void;
}>;

// ITEM-R8: the deadline of an action, as said and as a date.
function DeadlineFields({
  dueText,
  dueDate,
  onDueTextChange,
  onDueDateChange,
}: DeadlineFieldsProps) {
  return (
    <>
      <label className="block">
        {messages.items.dueTextLabel}
        <input
          type="text"
          className="block rounded-md border p-1"
          value={dueText}
          onChange={(event) => onDueTextChange(event.target.value)}
        />
      </label>
      <label className="block">
        {messages.items.dueDateLabel}
        <input
          type="date"
          className="block rounded-md border p-1"
          value={dueDate}
          onChange={(event) => onDueDateChange(event.target.value)}
        />
      </label>
    </>
  );
}

type AddItemFormProps = Readonly<{
  meetingId: string;
  externalParticipants: readonly ExternalParticipant[];
  onDone: () => void;
}>;

// ITEM-R20: an action or a decision added by hand. What is sent is decided by
// newItemPlanOf.
function AddItemForm({
  meetingId,
  externalParticipants,
  onDone,
}: AddItemFormProps) {
  const colleagues = useColleagues();
  const createItem = useCreateItem(meetingId);
  const [type, setType] = useState<'action' | 'decision'>('action');
  const [text, setText] = useState('');
  const [choice, setChoice] = useState(NEW_ITEM_NO_OWNER_CHOICE);
  const [otherName, setOtherName] = useState('');
  const [dueText, setDueText] = useState('');
  const [dueDate, setDueDate] = useState('');
  const plan = newItemPlanOf({
    type,
    text,
    choice,
    otherName,
    dueText,
    dueDate,
  });

  function save() {
    if (plan.kind === 'ready') {
      createItem.mutate(plan.body, { onSuccess: onDone });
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
        {messages.items.typeLabel}
        <select
          className="block rounded-md border p-1"
          value={type}
          onChange={(event) =>
            setType(event.target.value === 'decision' ? 'decision' : 'action')
          }
        >
          <option value="action">{messages.items.type.action}</option>
          <option value="decision">{messages.items.type.decision}</option>
        </select>
      </label>
      <label className="block">
        {messages.items.textLabel}
        <textarea
          className="block w-full rounded-md border p-1"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      <OwnerSelect
        colleagues={colleagues}
        externalParticipants={externalParticipants}
        choice={choice}
        otherName={otherName}
        placeholder={messages.items.chooseOwner}
        onChoiceChange={setChoice}
        onOtherNameChange={setOtherName}
      />
      {type === 'action' ? (
        <DeadlineFields
          dueText={dueText}
          dueDate={dueDate}
          onDueTextChange={setDueText}
          onDueDateChange={setDueDate}
        />
      ) : null}
      <div className="flex gap-1">
        <Button
          type="submit"
          size="xs"
          disabled={plan.kind === 'invalid' || createItem.isPending}
        >
          {messages.items.save}
        </Button>
        <Button type="button" size="xs" variant="outline" onClick={onDone}>
          {messages.items.cancel}
        </Button>
      </div>
      {createItem.isError ? (
        <p role="alert">{messages.items.addError}</p>
      ) : null}
    </form>
  );
}

// ITEM-R20: the button that opens the add form.
function AddItem({
  meetingId,
  externalParticipants,
}: Readonly<{
  meetingId: string;
  externalParticipants: readonly ExternalParticipant[];
}>) {
  const [isAdding, setIsAdding] = useState(false);
  if (isAdding) {
    return (
      <AddItemForm
        meetingId={meetingId}
        externalParticipants={externalParticipants}
        onDone={() => setIsAdding(false)}
      />
    );
  }
  return (
    <Button
      type="button"
      size="xs"
      variant="outline"
      onClick={() => setIsAdding(true)}
    >
      {messages.items.add}
    </Button>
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
