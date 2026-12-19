import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { createSession, deleteSession, getSession, listUsers } from '@/lib/api';

const UNAUTHORIZED = 401;

export const usersQuery = queryOptions({
  queryKey: ['users'],
  queryFn: async () => {
    const { data } = await listUsers({ throwOnError: true });
    return data.users;
  },
});

// A 401 means "no current user": the answer is null, not an error.
export const sessionQuery = queryOptions({
  queryKey: ['session'],
  queryFn: async () => {
    const { data, response } = await getSession();
    if (response?.status === UNAUTHORIZED) {
      return null;
    }
    if (data === undefined) {
      throw new Error('The session could not be read.');
    }
    return data.user;
  },
});

export function useUsers() {
  return useQuery(usersQuery);
}

export function useCurrentUser() {
  return useQuery(sessionQuery);
}

// No data of the previous user may stay in the cache: reset, not invalidate.
export function useChooseUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (userId: string) => {
      await createSession({ body: { userId }, throwOnError: true });
    },
    onSuccess: () => queryClient.resetQueries(),
    // The chosen user may be gone: read the list again.
    onError: () => queryClient.invalidateQueries({ queryKey: ['users'] }),
  });
}

export function useEndSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      await deleteSession({ throwOnError: true });
    },
    // No data of the previous user may stay in the cache.
    onSuccess: () => queryClient.resetQueries(),
  });
}
