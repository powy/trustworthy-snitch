import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { getLatestExtraction, startExtraction } from '@/lib/api';
import { extractionPollingIntervalOf, isReusedStart } from './extraction-view';

const CONFLICT = 409;

// The latest run of a meeting, or null when none was started. EXT-R23: read
// again every 2 seconds while it is pending or running. A read that failed
// after its retries stops the polling: the error may be permanent (a revoked
// share, an ended session), and the page says to reload.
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
    refetchInterval: (query) =>
      query.state.status === 'error'
        ? false
        : extractionPollingIntervalOf(query.state.data),
  });
}

export function useLatestExtraction(meetingId: string) {
  return useQuery(latestExtractionQuery(meetingId));
}

// A 409 (another user started a run) is not an error: the latest run is read
// again and followed. Any other failure throws. The result says whether the
// start reused the finished run (EXT-D11). The latest run is read again
// after a failed start too: the API may have written a run before failing.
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
      return { wasReused: isReusedStart(response.status) };
    },
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: ['meetings', meetingId, 'extractions'],
      }),
  });
}
