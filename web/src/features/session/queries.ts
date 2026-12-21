import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { getMeta, getSession, signIn, signOut } from '@/lib/api';

const UNAUTHORIZED = 401;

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

// AUTH-Q2: the users to sign in as, listed only when the sample was loaded.
export const sampleUsersQuery = queryOptions({
  queryKey: ['meta', 'sample-users'],
  queryFn: async () => {
    const { data } = await getMeta({ throwOnError: true });
    return data.sampleUsers;
  },
});

export function useCurrentUser() {
  return useQuery(sessionQuery);
}

export function useSampleUsers() {
  return useQuery(sampleUsersQuery);
}

export class InvalidCredentialsError extends Error {
  constructor() {
    super('The email or the password is wrong.');
    this.name = 'InvalidCredentialsError';
  }
}

export type SignInCredentials = { email: string; password: string };

// No data of the previous user may stay in the cache: reset, not invalidate.
export function useSignIn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (credentials: SignInCredentials) => {
      const { response } = await signIn({ body: credentials });
      if (response?.status === UNAUTHORIZED) {
        throw new InvalidCredentialsError();
      }
      if (response?.ok !== true) {
        throw new Error('The sign-in failed.');
      }
    },
    onSuccess: () => queryClient.resetQueries(),
  });
}

export function useSignOut() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      await signOut({ throwOnError: true });
    },
    // No data of the previous user may stay in the cache.
    onSuccess: () => queryClient.resetQueries(),
  });
}
