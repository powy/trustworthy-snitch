import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  getMeeting,
  getMeetingTranscript,
  listMeetings,
  revokeMeetingShare,
} from '@/lib/api';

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

// MEET-R13: after a revocation the list and this meeting are read again, also
// when it failed: a share already gone then leaves the page.
export function useRevokeShare(meetingId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (userId: string) => {
      await revokeMeetingShare({
        path: { meetingId, userId },
        throwOnError: true,
      });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['meetings'] }),
  });
}
