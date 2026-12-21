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
  listMeetingItems,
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
