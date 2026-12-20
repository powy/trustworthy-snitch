import {
  keepPreviousData,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  createItem,
  listColleagues,
  listItemShares,
  listMeetingItems,
  shareItem,
  updateItem,
  type CreateItemBody,
  type UpdateItemBody,
} from '@/lib/api';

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

// ITEM-R13: the users of the current user's organization.
export function useColleagues() {
  return useQuery({
    queryKey: ['colleagues'],
    queryFn: async () => {
      const { data } = await listColleagues({ throwOnError: true });
      return data.users;
    },
  });
}

// ITEM-R20: an item added by hand; the lists of the meeting are read again.
export function useCreateItem(meetingId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: CreateItemBody) => {
      await createItem({
        path: { meetingId },
        body,
        throwOnError: true,
      });
    },
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: ['meetings', meetingId, 'items'],
      }),
  });
}

// ITEM-R1: a change of one item; the lists of the meeting are read again.
export function useUpdateItem(meetingId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (
      variables: Readonly<{ itemId: string; body: UpdateItemBody }>,
    ) => {
      await updateItem({
        path: { itemId: variables.itemId },
        body: variables.body,
        throwOnError: true,
      });
    },
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: ['meetings', meetingId, 'items'],
      }),
  });
}

// SHARE-R12: the colleagues an item is shared with.
export function useItemShares(itemId: string) {
  return useQuery({
    queryKey: ['items', itemId, 'shares'],
    queryFn: async () => {
      const { data } = await listItemShares({
        path: { itemId },
        throwOnError: true,
      });
      return data.shares;
    },
  });
}

// SHARE-R1, SHARE-R12: sharing an item reads its recipients and the items
// shared with the current user again.
export function useShareItem(itemId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (userId: string) => {
      await shareItem({
        path: { itemId },
        body: { userId },
        throwOnError: true,
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ['items', itemId, 'shares'],
      });
      await queryClient.invalidateQueries({ queryKey: ['shared-items'] });
    },
  });
}
