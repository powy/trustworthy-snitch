import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  createSession,
  deleteSession,
  getSession,
  getMeta,
  listUsers,
} from '@/lib/api';

const UNAUTHORIZED = 401;

export const metaQuery = queryOptions({
  queryKey: ['meta'],
  queryFn: async () => {
    const { data } = await getMeta({ throwOnError: true });
    return data;
  },
});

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

export function useMeta() {
  return useQuery(metaQuery);
}

export function useUsers() {
  return useQuery(usersQuery);
}

export function useCurrentUser() {
  return useQuery(sessionQuery);
}

// Everything that depends on the current user is read again afterwards.
export function useChooseUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (userId: string) => {
      await createSession({ body: { userId }, throwOnError: true });
    },
    onSuccess: () => queryClient.invalidateQueries(),
  });
}

export function useEndSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      await deleteSession({ throwOnError: true });
    },
    onSuccess: () => queryClient.invalidateQueries(),
  });
}
