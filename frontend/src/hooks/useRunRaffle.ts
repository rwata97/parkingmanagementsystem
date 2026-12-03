import { useMutation, useQueryClient } from "@tanstack/react-query";
import { raffleApi } from "@/services/raffleApi";
import type { Raffle } from "./useRafflesList";

type UseRunRaffleResult = {
  runRaffle: (cycle: string) => void;
  runRaffleAsync: (cycle: string) => Promise<Raffle>;
  isRunning: boolean;
  error: Error | null;
};

export function useRunRaffle(): UseRunRaffleResult {
  const qc = useQueryClient();

  const mutation = useMutation({
    mutationFn: (cycle: string) =>
      raffleApi.run(cycle),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "raffles", "list"] });
      qc.invalidateQueries({ queryKey: ["admin", "cycles"] });
      qc.invalidateQueries({ queryKey: ["raffles", "current"] });
      qc.invalidateQueries({ queryKey: ["spots", "all"] });
      qc.invalidateQueries({ queryKey: ["resident", "raffleHistory"] });
    },
  });

  return {
    runRaffle: mutation.mutate,
    runRaffleAsync: mutation.mutateAsync,
    isRunning: mutation.isPending,
    error: mutation.error as Error | null,
  };
}
