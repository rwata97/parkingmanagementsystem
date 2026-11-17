import {
  useQuery,
  useMutation,
  useQueryClient,
  UseQueryResult,
  UseMutationResult,
} from "@tanstack/react-query";
import { accountApi, type AccountUser, type AuthResult, type Role, type VehicleDetails } from "@/services/accountApi";

export type { Role, VehicleDetails };
export type User = AccountUser;
export type AuthResponse = AuthResult;

export function useCurrentUser(): UseQueryResult<User | null, Error> {
  return useQuery<User | null>({
    queryKey: ["auth", "me"],
    queryFn: () => accountApi.currentUser(),
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
}

export function useLogin(): UseMutationResult<AuthResponse, Error, { email: string; password: string }> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input) => accountApi.signIn(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["auth", "me"] }),
  });
}

export function useRegister(): UseMutationResult<
  AuthResponse,
  Error,
  { name: string; email: string; password: string; vehicle?: VehicleDetails }
> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input) => accountApi.signUp(input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["auth", "me"] }),
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => accountApi.signOut(),
    onSuccess: () => qc.removeQueries({ queryKey: ["auth"] }),
  });
}

export function useDeleteAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (currentPassword: string) => accountApi.deleteAccount(currentPassword),
    onSuccess: () => qc.removeQueries({ queryKey: ["auth"] }),
  });
}
