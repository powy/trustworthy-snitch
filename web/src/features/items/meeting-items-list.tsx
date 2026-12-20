import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useTranscript } from '@/features/meetings/queries';
import { messages } from '@/messages/fr';
import {
  dueLabelOf,
  itemMarksOf,
  originLabelOf,
  sourceTurnsOf,
  splitItemsByType,
  visibleItemsOf,
} from './meeting-items';
import { useMeetingItems } from './queries';

type MeetingItemsListProps = Readonly<{
  meetingId: string;
  extractionVersion: string;
  onSelectSourceTurn: (turnIndex: number) => void;
}>;

// EXT-R26: read-only. Nothing is shown while the meeting has no item.
export function MeetingItemsList({
  meetingId,
  extractionVersion,
  onSelectSourceTurn,
}: MeetingItemsListProps) {
  const items = useMeetingItems(meetingId, extractionVersion);
  const transcript = useTranscript(meetingId);
  const turns = transcript.data ?? [];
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
        turns={turns}
        onSelectSourceTurn={onSelectSourceTurn}
        withDueDate
      />
      <ItemsBlock
        title={messages.items.decisions}
        emptyText={messages.items.noDecisions}
        items={decisions}
        turns={turns}
        onSelectSourceTurn={onSelectSourceTurn}
        withDueDate={false}
      />
    </div>
  );
}

type ListedItem = NonNullable<
  ReturnType<typeof useMeetingItems>['data']
>[number];

type ItemsBlockProps = Readonly<{
  title: string;
  emptyText: string;
  items: readonly ListedItem[];
  turns: Parameters<typeof sourceTurnsOf>[1];
  onSelectSourceTurn: (turnIndex: number) => void;
  withDueDate: boolean;
}>;

function ItemsBlock({
  title,
  emptyText,
  items,
  turns,
  onSelectSourceTurn,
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
            <li key={item.id}>
              <p>{item.text}</p>
              <p className="text-sm text-muted-foreground">
                {messages.items.owner} {item.owner.name}
                {withDueDate
                  ? ` · ${messages.items.dueDate} ${dueLabelOf(item)}`
                  : null}
              </p>
              <p className="text-sm">
                {itemMarksOf(item).map((mark) => (
                  <span key={mark} className="mr-2 rounded-md border px-1">
                    {mark}
                  </span>
                ))}
                <span className="text-muted-foreground">
                  {originLabelOf(item)}
                </span>
              </p>
              <SourceTurns
                sourceTurns={sourceTurnsOf(item, turns)}
                onSelectSourceTurn={onSelectSourceTurn}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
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
