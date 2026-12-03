import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { raffleApi, type CycleRecord } from "@/services/raffleApi";

export function useAdminCycles(): UseQueryResult<CycleRecord[], Error> {
  return useQuery({
    queryKey: ["admin", "cycles"],
    queryFn: raffleApi.cycles,
    staleTime: 60_000,
  });
}
