import { Link } from '@tanstack/react-router';
import { accessLabelOf } from '@/features/meetings/access-label';
import {
  formatDurationMinutes,
  formatMeetingDate,
} from '@/features/meetings/format';
import { useMeetings } from '@/features/meetings/queries';
import { messages } from '@/messages/fr';

export function MeetingsPage() {
  const meetings = useMeetings();

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">{messages.meetings.title}</h1>
      {meetings.isPending ? <p>{messages.common.loading}</p> : null}
      {meetings.isError ? (
        <p role="alert">{messages.common.loadError}</p>
      ) : null}
      {meetings.data?.length === 0 ? (
        <p className="text-muted-foreground">{messages.meetings.empty}</p>
      ) : null}
      {meetings.data !== undefined && meetings.data.length > 0 ? (
        <ul className="space-y-3">
          {meetings.data.map((meeting) => (
            <li key={meeting.id} className="space-y-1 rounded-md border p-3">
              <Link
                to="/meetings/$meetingId"
                params={{ meetingId: meeting.id }}
                className="font-medium underline"
              >
                {meeting.title}
              </Link>
              <p className="text-sm text-muted-foreground">
                {formatMeetingDate(meeting.startedAt)}
                {' · '}
                {formatDurationMinutes(meeting.durationMinutes)}
              </p>
              <p className="text-sm">{accessLabelOf(meeting)}</p>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
