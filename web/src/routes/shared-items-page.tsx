import { Link } from '@tanstack/react-router';
import {
  actionStatusLabelOf,
  dueLabelOf,
  reviewStateLabelOf,
} from '@/features/items/meeting-items';
import { formatMeetingDate } from '@/features/meetings/format';
import { useSharedItems } from '@/features/sharing/queries';
import { sharedItemSourceOf } from '@/features/sharing/shared-item-view';
import { messages } from '@/messages/fr';

type SharedItem = NonNullable<
  ReturnType<typeof useSharedItems>['data']
>[number];

// SHARE-R13: the items shared with the user, without the transcript.
export function SharedItemsPage() {
  const sharedItems = useSharedItems();

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">{messages.sharing.title}</h1>
      {sharedItems.isPending ? <p>{messages.common.loading}</p> : null}
      {sharedItems.isError ? (
        <p role="alert">{messages.common.loadError}</p>
      ) : null}
      {sharedItems.data?.length === 0 ? (
        <p className="text-muted-foreground">{messages.sharing.empty}</p>
      ) : null}
      {sharedItems.data !== undefined && sharedItems.data.length > 0 ? (
        <ul aria-label={messages.sharing.title} className="space-y-3">
          {sharedItems.data.map((item) => (
            <SharedItemRow key={item.id} item={item} />
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function SharedItemRow({ item }: Readonly<{ item: SharedItem }>) {
  const source = sharedItemSourceOf(item);
  return (
    <li className="space-y-1 rounded-md border p-3">
      <p className="text-sm font-medium">
        {messages.items.type[item.type]}
        {' · '}
        {reviewStateLabelOf(item.reviewState)}
      </p>
      <p>{item.text}</p>
      <p className="text-sm text-muted-foreground">
        {messages.items.owner} {item.owner.name}
        {item.type === 'action'
          ? ` · ${messages.items.dueDate} ${dueLabelOf(item)}`
          : null}
        {item.actionStatus === null
          ? null
          : ` · ${messages.items.status} ${actionStatusLabelOf(item.actionStatus)}`}
      </p>
      <p className="text-sm text-muted-foreground">
        {messages.sharing.meeting} {item.meeting.title}
        {' · '}
        {formatMeetingDate(item.meeting.startedAt)}
      </p>
      {item.sharedBy === null ? null : (
        <p className="text-sm">
          {messages.sharing.sharedBy(item.sharedBy.name)}
        </p>
      )}
      {source.kind === 'meeting' ? (
        <Link
          to="/meetings/$meetingId"
          params={{ meetingId: source.meetingId }}
          className="underline"
        >
          {messages.sharing.openMeeting}
        </Link>
      ) : (
        <p className="text-sm text-muted-foreground">
          {messages.sharing.noTranscriptAccess}
        </p>
      )}
    </li>
  );
}
