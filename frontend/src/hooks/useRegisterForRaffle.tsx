import {
  useMutation,
  useQueryClient,
  UseMutationResult,
} from "@tanstack/react-query";
import { raffleApi } from "@/services/raffleApi";

type RegisterPayload = {
  residentId?: string;
};

export function useRegisterForRaffle(): UseMutationResult<unknown, Error, void> {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      return raffleApi.register();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["raffles", "current"] });
      qc.invalidateQueries({ queryKey: ["spots", "all"] });
      qc.invalidateQueries({ queryKey: ["resident", "raffleHistory"] });
    },
  });
}
