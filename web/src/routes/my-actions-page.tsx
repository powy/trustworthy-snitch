import { Link } from '@tanstack/react-router';
import { dueLabelOf } from '@/features/items/meeting-items';
import { formatMeetingDate } from '@/features/meetings/format';
import { useMyActions } from '@/features/sharing/queries';
import { sharedItemSourceOf } from '@/features/sharing/shared-item-view';
import { messages } from '@/messages/fr';

type MyAction = NonNullable<ReturnType<typeof useMyActions>['data']>[number];

// SHARE-R14: the open actions of the user, soonest deadline first (the order
// is the API's).
export function MyActionsPage() {
  const myActions = useMyActions();

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">{messages.myActions.title}</h1>
      {myActions.isPending ? <p>{messages.common.loading}</p> : null}
      {myActions.isError ? (
        <p role="alert">{messages.common.loadError}</p>
      ) : null}
      {myActions.data?.length === 0 ? (
        <p className="text-muted-foreground">{messages.myActions.empty}</p>
      ) : null}
      {myActions.data !== undefined && myActions.data.length > 0 ? (
        <ul aria-label={messages.myActions.title} className="space-y-3">
          {myActions.data.map((action) => (
            <MyActionRow key={action.id} action={action} />
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function MyActionRow({ action }: Readonly<{ action: MyAction }>) {
  const source = sharedItemSourceOf(action);
  return (
    <li className="space-y-1 rounded-md border p-3">
      <p>{action.text}</p>
      {action.reviewState === 'proposed' ? (
        <p className="text-sm font-medium">{messages.items.toValidate}</p>
      ) : null}
      <p className="text-sm text-muted-foreground">
        {messages.items.dueDate} {dueLabelOf(action)}
      </p>
      <p className="text-sm text-muted-foreground">
        {messages.sharing.meeting} {action.meeting.title}
        {' · '}
        {formatMeetingDate(action.meeting.startedAt)}
      </p>
      {action.sharedBy === null ? null : (
        <p className="text-sm">
          {messages.sharing.sharedBy(action.sharedBy.name)}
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
