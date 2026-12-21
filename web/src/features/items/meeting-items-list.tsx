import { messages } from '@/messages/fr';
import { dueLabelOf, splitItemsByType } from './meeting-items';
import { useMeetingItems } from './queries';

type MeetingItemsListProps = Readonly<{
  meetingId: string;
  extractionVersion: string;
}>;

// EXT-R26: read-only. Nothing is shown while the meeting has no item.
export function MeetingItemsList({
  meetingId,
  extractionVersion,
}: MeetingItemsListProps) {
  const items = useMeetingItems(meetingId, extractionVersion);

  if (items.isError) {
    return <p role="alert">{messages.common.loadError}</p>;
  }
  if (items.data === undefined || items.data.length === 0) {
    return null;
  }
  const { actions, decisions } = splitItemsByType(items.data);
  return (
    <div className="space-y-4">
      <ItemsBlock
        title={messages.items.actions}
        emptyText={messages.items.noActions}
        items={actions}
        withDueDate
      />
      <ItemsBlock
        title={messages.items.decisions}
        emptyText={messages.items.noDecisions}
        items={decisions}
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
  withDueDate: boolean;
}>;

function ItemsBlock({ title, emptyText, items, withDueDate }: ItemsBlockProps) {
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
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
