import { fetchAPI } from "@/lib/fetchAPI";

export type Page<T> = { items: T[]; total: number; limit: number; offset: number };
export type CurrentCycle = { id: string; cycle: string; registrationClosesAt: string; state: string; regOpen: boolean; count: number; registered: boolean };
export type CycleRecord = { id: string; cycle: string; registrationClosesAt: string; state: string; count: number };
export type Spot = { id: string; status: "available" | "assigned" | "reserved" | "maintenance"; residentId?: string | null };
export type Resident = { id: string; name: string; email: string; vehicle?: { type: string; plate: string } };
export type Outcome = { residentId: string; status: "selected" | "not_selected"; spotId: string | null };
export type RaffleResult = { id: string; cycle: string; ranAt: string; outcomes: Outcome[] };
export type ResidentHistory = { cycle: string; result: "Selected" | "Not selected"; spot: string | null };

const page = (limit = 100) => `?limit=${limit}&offset=0`;
export const raffleApi = {
  current: () => fetchAPI<CurrentCycle>("/api/v1/raffles/current"),
  register: () => fetchAPI<{ registered: boolean; cycle: string }>("/api/v1/raffles/register", { method: "POST" }),
  history: async () => (await fetchAPI<Page<ResidentHistory>>(`/api/v1/resident/raffle-history${page()}`)).items,
  spots: async () => (await fetchAPI<Page<Spot>>(`/api/v1/spots${page()}`)).items,
  residents: async () => (await fetchAPI<Page<Resident>>(`/api/v1/residents${page()}`)).items,
  results: async () => (await fetchAPI<Page<RaffleResult>>(`/api/v1/admin/raffles${page()}`)).items,
  cycles: async () => (await fetchAPI<Page<CycleRecord>>(`/api/v1/admin/cycles/list${page()}`)).items,
  transition: (id: string, action: "start" | "close" | "reopen", reason?: string) => fetchAPI<{ id: string; state: string }>(`/api/v1/admin/cycles/${id}/${action}`, { method: "POST", body: JSON.stringify(reason ? { reason } : {}) }),
  run: (id: string) => fetchAPI<RaffleResult>(`/api/v1/admin/cycles/${id}/run`, { method: "POST" }),
};
