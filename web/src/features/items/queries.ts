import {
  keepPreviousData,
  queryOptions,
  useQuery,
} from '@tanstack/react-query';
import { listMeetingItems } from '@/lib/api';

// The version of the latest extraction is part of the key: the list is read
// again when a run ends, and the previous list stays shown meanwhile.
export function meetingItemsQuery(
  meetingId: string,
  extractionVersion: string,
) {
  return queryOptions({
    queryKey: ['meetings', meetingId, 'items', extractionVersion],
    queryFn: async () => {
      const { data } = await listMeetingItems({
        path: { meetingId },
        throwOnError: true,
      });
      return data.items;
    },
    placeholderData: keepPreviousData,
  });
}

export function useMeetingItems(meetingId: string, extractionVersion: string) {
  return useQuery(meetingItemsQuery(meetingId, extractionVersion));
}
