import { useQuery } from '@tanstack/react-query';
import { listSharedItems } from '@/lib/api';

// SHARE-R13: the items shared with the current user.
export function useSharedItems() {
  return useQuery({
    queryKey: ['shared-items'],
    queryFn: async () => {
      const { data } = await listSharedItems({ throwOnError: true });
      return data.items;
    },
  });
}
