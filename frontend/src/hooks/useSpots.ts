import { UseQueryResult, useQuery } from "@tanstack/react-query";
import { raffleApi, type Spot } from "@/services/raffleApi";
export type { Spot } from "@/services/raffleApi";

export function useSpots(): UseQueryResult<Spot[], Error> {
  return useQuery<Spot[]>({
    queryKey: ["spots", "all"],
    queryFn: raffleApi.spots,
    staleTime: 30_000,
  });
}
