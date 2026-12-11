import { UseQueryResult, useQuery } from "@tanstack/react-query";
import { raffleApi, type RaffleResult } from "@/services/raffleApi";

export type Raffle = RaffleResult;

export function useRafflesList(): UseQueryResult<Raffle[], Error> {
  return useQuery<Raffle[]>({
    queryKey: ["admin", "raffles", "list"],
    queryFn: raffleApi.results,
    staleTime: 60_000,
  });
}
