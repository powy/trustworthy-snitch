import { Link, useParams } from '@tanstack/react-router';
import { useState } from 'react';
import { ExtractionPanel } from '@/features/extraction/extraction-panel';
import { extractionVersionOf } from '@/features/extraction/extraction-view';
import { useLatestExtraction } from '@/features/extraction/queries';
import { MeetingItemsList } from '@/features/items/meeting-items-list';
import {
  formatDurationMinutes,
  formatMeetingDate,
} from '@/features/meetings/format';
import { MeetingShares } from '@/features/meetings/meeting-shares';
import { useMeeting, useTranscript } from '@/features/meetings/queries';
import { canRevokeSharesOf } from '@/features/meetings/share-revocation';
import { useCurrentUser } from '@/features/session/queries';
import { formatTurnTime } from '@/lib/format-turn-time';
import { messages } from '@/messages/fr';

export function MeetingPage() {
  const { meetingId } = useParams({ from: '/meetings/$meetingId' });
  const meeting = useMeeting(meetingId);
  const currentUser = useCurrentUser();
  const [highlightedTurnIndex, setHighlightedTurnIndex] = useState<
    number | null
  >(null);
  // ITEM-R14: in the click handler, not an effect, so that choosing the same
  // turn again brings it back into view.
  function selectSourceTurn(turnIndex: number) {
    setHighlightedTurnIndex(turnIndex);
    document
      .getElementById(`turn-${turnIndex}`)
      ?.scrollIntoView({ block: 'center' });
  }
  const canRevokeShares =
    meeting.data !== undefined &&
    meeting.data !== null &&
    currentUser.data !== undefined &&
    currentUser.data !== null &&
    canRevokeSharesOf(meeting.data, currentUser.data.id);

  return (
    <section className="space-y-4">
      <Link to="/" className="underline">
        {messages.meeting.backToList}
      </Link>
      {meeting.isPending ? <p>{messages.common.loading}</p> : null}
      {meeting.isError ? <p role="alert">{messages.common.loadError}</p> : null}
      {meeting.data === null ? <p>{messages.meeting.notFound}</p> : null}
      {meeting.data ? (
        <>
          <h1 className="text-2xl font-semibold">{meeting.data.title}</h1>
          <p className="text-sm text-muted-foreground">
            {formatMeetingDate(meeting.data.startedAt)}
            {' · '}
            {formatDurationMinutes(meeting.data.durationMinutes)}
            {' · '}
            {meeting.data.organizationName}
          </p>
          {meeting.data.access === 'outside' ? (
            <p role="note" className="rounded-md border p-3">
              {messages.meeting.outsideNotice}
            </p>
          ) : null}
          <p>
            {messages.meeting.owner} {meeting.data.owner.name}
          </p>
          <div>
            <h2 className="font-semibold">{messages.meeting.participants}</h2>
            <ul>
              {meeting.data.participants.map((participant) => (
                <li key={participant.id}>{participant.name}</li>
              ))}
            </ul>
          </div>
          {meeting.data.externalParticipants.length > 0 ? (
            <div>
              <h2 className="font-semibold">
                {messages.meeting.externalParticipants}
              </h2>
              <ul>
                {meeting.data.externalParticipants.map((participant) => (
                  <li key={participant.id}>{participant.name}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {meeting.data.shares !== undefined &&
          meeting.data.shares.length > 0 ? (
            <MeetingShares
              meetingId={meetingId}
              shares={meeting.data.shares}
              canRevoke={canRevokeShares}
            />
          ) : null}
          {meeting.data.access === 'member' && currentUser.data ? (
            <MemberExtraction
              meetingId={meetingId}
              currentUserId={currentUser.data.id}
              externalParticipants={meeting.data.externalParticipants}
              onSelectSourceTurn={selectSourceTurn}
            />
          ) : null}
          <Transcript
            meetingId={meetingId}
            highlightedTurnIndex={highlightedTurnIndex}
          />
        </>
      ) : null}
    </section>
  );
}

// Member access only: the extraction routes answer 404 to outside access.
function MemberExtraction({
  meetingId,
  currentUserId,
  externalParticipants,
  onSelectSourceTurn,
}: {
  meetingId: string;
  currentUserId: string;
  externalParticipants: ReadonlyArray<Readonly<{ id: string; name: string }>>;
  onSelectSourceTurn: (turnIndex: number) => void;
}) {
  const latestRun = useLatestExtraction(meetingId);
  const transcript = useTranscript(meetingId);
  return (
    <>
      <ExtractionPanel meetingId={meetingId} />
      <MeetingItemsList
        meetingId={meetingId}
        currentUserId={currentUserId}
        extractionVersion={extractionVersionOf(latestRun.data ?? null)}
        externalParticipants={externalParticipants}
        turns={transcript.data ?? []}
        onSelectSourceTurn={onSelectSourceTurn}
      />
    </>
  );
}

function Transcript({
  meetingId,
  highlightedTurnIndex,
}: {
  meetingId: string;
  highlightedTurnIndex: number | null;
}) {
  const turns = useTranscript(meetingId);

  if (turns.isPending) {
    return <p>{messages.common.loading}</p>;
  }
  if (turns.isError) {
    return <p role="alert">{messages.common.loadError}</p>;
  }
  // A 404 here: the access was revoked since the meeting was read.
  if (turns.data === null) {
    return <p>{messages.meeting.notFound}</p>;
  }
  return (
    <div className="space-y-2">
      <h2 className="font-semibold">{messages.meeting.transcript}</h2>
      {turns.data.length === 0 ? (
        <p className="text-muted-foreground">
          {messages.meeting.emptyTranscript}
        </p>
      ) : (
        <ol aria-label={messages.meeting.transcript} className="space-y-2">
          {turns.data.map((turn) => (
            <li
              key={turn.index}
              id={`turn-${turn.index}`}
              aria-current={
                turn.index === highlightedTurnIndex ? 'true' : undefined
              }
              className={
                turn.index === highlightedTurnIndex
                  ? 'rounded-md bg-muted p-1'
                  : undefined
              }
            >
              <span className="font-medium">{turn.speaker}</span>{' '}
              <span className="text-sm text-muted-foreground">
                {formatTurnTime(turn.startSeconds)}
              </span>
              <p>{turn.text}</p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
