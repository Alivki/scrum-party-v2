import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { authClient } from "~/lib/auth-client";
import { getCurrentUser } from "~/lib/fns/users";

export const currentUserQuery = queryOptions({
  queryKey: ["currentUser"],
  queryFn: () => getCurrentUser(),
  staleTime: 30_000,
});

export function useCurrentUser() {
  return useQuery(currentUserQuery);
}

export function useLogout() {
  const qc = useQueryClient();
  return async () => {
    await authClient.signOut();
    qc.clear();
    window.location.href = "/";
  };
}
