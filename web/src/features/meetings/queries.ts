import { queryOptions, useQuery } from '@tanstack/react-query';
import { getMeeting, getMeetingTranscript, listMeetings } from '@/lib/api';

const NOT_FOUND = 404;

export const meetingsQuery = queryOptions({
  queryKey: ['meetings'],
  queryFn: async () => {
    const { data } = await listMeetings({ throwOnError: true });
    return data.meetings;
  },
});

// A 404 means "no such meeting for this user": the answer is null, not an
// error. Any other failure throws.
export function meetingQuery(meetingId: string) {
  return queryOptions({
    queryKey: ['meetings', meetingId],
    queryFn: async () => {
      const { data, response } = await getMeeting({ path: { meetingId } });
      if (response?.status === NOT_FOUND) {
        return null;
      }
      if (data === undefined) {
        throw new Error('The meeting could not be read.');
      }
      return data;
    },
  });
}

export function transcriptQuery(meetingId: string) {
  return queryOptions({
    queryKey: ['meetings', meetingId, 'transcript'],
    queryFn: async () => {
      const { data, response } = await getMeetingTranscript({
        path: { meetingId },
      });
      if (response?.status === NOT_FOUND) {
        return null;
      }
      if (data === undefined) {
        throw new Error('The transcript could not be read.');
      }
      return data.turns;
    },
  });
}

export function useMeetings() {
  return useQuery(meetingsQuery);
}

export function useMeeting(meetingId: string) {
  return useQuery(meetingQuery(meetingId));
}

export function useTranscript(meetingId: string) {
  return useQuery(transcriptQuery(meetingId));
}
