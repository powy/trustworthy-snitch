import { useQuery } from '@tanstack/react-query';
import { listMyActions, listSharedItems } from '@/lib/api';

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

// SHARE-R14: the open actions of the current user.
export function useMyActions() {
  return useQuery({
    queryKey: ['my-actions'],
    queryFn: async () => {
      const { data } = await listMyActions({ throwOnError: true });
      return data.actions;
    },
  });
}
