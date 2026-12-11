import { UseQueryResult, useQuery } from "@tanstack/react-query";
import { raffleApi, type CurrentCycle } from "@/services/raffleApi";

export type CurrentRaffle = CurrentCycle;

export function useCurrentRaffle(): UseQueryResult<CurrentRaffle, Error> {
  return useQuery<CurrentRaffle>({
    queryKey: ["raffles", "current"],
    queryFn: raffleApi.current,
    staleTime: 60_000,
  });
}
