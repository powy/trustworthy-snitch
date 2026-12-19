import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { getLatestExtraction, startExtraction } from '@/lib/api';
import { extractionPollingIntervalOf } from './extraction-view';

const CONFLICT = 409;

// The latest run of a meeting, or null when none was started. EXT-R23: read
// again every 2 seconds while it is pending or running.
export function latestExtractionQuery(meetingId: string) {
  return queryOptions({
    queryKey: ['meetings', meetingId, 'extractions', 'latest'],
    queryFn: async () => {
      const { data } = await getLatestExtraction({
        path: { meetingId },
        throwOnError: true,
      });
      return data.run;
    },
    refetchInterval: (query) => extractionPollingIntervalOf(query.state.data),
  });
}

export function useLatestExtraction(meetingId: string) {
  return useQuery(latestExtractionQuery(meetingId));
}

// A 409 (another user started a run) is not an error: the latest run is read
// again and followed. Any other failure throws.
export function useStartExtraction(meetingId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { response } = await startExtraction({ path: { meetingId } });
      if (response === undefined) {
        throw new Error('The extraction could not be started.');
      }
      if (!response.ok && response.status !== CONFLICT) {
        throw new Error('The extraction could not be started.');
      }
    },
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: ['meetings', meetingId, 'extractions'],
      }),
  });
}
