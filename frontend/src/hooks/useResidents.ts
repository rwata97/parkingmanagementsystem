import { UseQueryResult, useQuery } from "@tanstack/react-query";
import { raffleApi, type Resident } from "@/services/raffleApi";

export function useResidents(): UseQueryResult<Resident[], Error> {
  return useQuery<Resident[]>({
    queryKey: ["admin", "residents"],
    queryFn: raffleApi.residents,
    staleTime: 60_000,
  });
}
