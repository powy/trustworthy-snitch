import { queryOptions, useQuery } from '@tanstack/react-query';
import { getMeta } from '@/lib/api';

export const metaQuery = queryOptions({
  queryKey: ['meta'],
  queryFn: async () => {
    const { data } = await getMeta({ throwOnError: true });
    return data;
  },
});

export function useMeta() {
  return useQuery(metaQuery);
}
