import { useMemo } from "react";
import {
  AppShell,
  DataTable,
  ParkingGrid,
  RafflePanel,
} from "@/components/organisms";

import { useResidents } from "@/hooks/useResidents";
import { useAdminCycles } from "@/hooks/useAdminCycles";
import { useSpots } from "@/hooks/useSpots";
import { useCurrentRaffle } from "@/hooks/useCurrentRaffle";
import { useRafflesList } from "@/hooks/useRafflesList";
import { useRunRaffle } from "@/hooks/useRunRaffle";
import { Button, RequestError } from "@/components/atoms";
import { raffleApi } from "@/services/raffleApi";
import { useMutation, useQueryClient } from "@tanstack/react-query";

type ResidentRow = { name: string; email: string; vehicle: string };
type SpotRow = {
  id: string;
  status: "available" | "assigned" | "reserved" | "maintenance";
  residentName?: string;
};

export default function AdminPage() {
  const residentsQ = useResidents();
  const spotsQ = useSpots();
  const currentRaffleQ = useCurrentRaffle();
  const rafflesQ = useRafflesList();
  const cyclesQ = useAdminCycles();
  const { runRaffleAsync, isRunning, error: runError } = useRunRaffle();
  const queryClient = useQueryClient();
  const transition = useMutation({
    mutationFn: (action: "start" | "close" | "reopen") => raffleApi.transition(currentRaffleQ.data!.id, action),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["raffles", "current"] }),
  });

  const loading =
    residentsQ.isLoading ||
    spotsQ.isLoading ||
    currentRaffleQ.isLoading ||
    rafflesQ.isLoading ||
    cyclesQ.isLoading;

  // map residents into table rows
  const residentRows: ResidentRow[] =
    residentsQ.data?.map((r) => ({
      name: r.name,
      email: r.email,
      vehicle: r.vehicle?.type ?? "—",
    })) ?? [];

  // just cast the spots – they already match your ParkingGrid shape
  const spots: SpotRow[] = (spotsQ.data ?? []).map((spot) => ({
    id: spot.id,
    status: spot.status,
    residentName: spot.residentId ?? undefined,
  }));

  const registeredCount = currentRaffleQ.data?.count ?? 0;

  const lastRunAt = useMemo(() => {
    const history = rafflesQ.data ?? [];
    if (!history.length) return undefined;
    const mostRecent = [...history].sort(
      (a, b) => new Date(b.ranAt).getTime() - new Date(a.ranAt).getTime()
    )[0];
    return mostRecent.ranAt;
  }, [rafflesQ.data]);

  const nextRunAt: string | undefined = undefined; // still optional
  const resultRows = (rafflesQ.data ?? []).flatMap((raffle) => raffle.outcomes.map((outcome) => ({
    cycle: raffle.cycle,
    resident: residentsQ.data?.find((resident) => resident.id === outcome.residentId)?.name ?? outcome.residentId,
    result: outcome.status === "selected" ? "Selected" : "Not selected",
    spot: outcome.spotId ?? "—",
  })));

  const handleRunRaffle = async () => {
    const cycleId = currentRaffleQ.data?.id;
    if (!cycleId) return;
    await runRaffleAsync(cycleId);
  };
  const closedCycles = (cyclesQ.data ?? []).filter((cycle) =>
    cycle.state === "registration_closed" && cycle.id !== currentRaffleQ.data?.id
  );


  return (
    <AppShell>
      <div className="space-y-6">
        {residentsQ.error && <RequestError error={residentsQ.error} retry={() => void residentsQ.refetch()} />}
        {spotsQ.error && <RequestError error={spotsQ.error} retry={() => void spotsQ.refetch()} />}
        {currentRaffleQ.error && <RequestError error={currentRaffleQ.error} retry={() => void currentRaffleQ.refetch()} />}
        {rafflesQ.error && <RequestError error={rafflesQ.error} retry={() => void rafflesQ.refetch()} />}
        {cyclesQ.error && <RequestError error={cyclesQ.error} retry={() => void cyclesQ.refetch()} />}
        <section className="rounded-2xl border bg-white p-5">
          <RafflePanel
            lastRunAt={lastRunAt}
            nextRunAt={nextRunAt}
            registeredCount={registeredCount}
            totalResidents={residentRows.length}
            onRunRaffle={handleRunRaffle}
            cycleId={currentRaffleQ.data?.id}
            cycleState={currentRaffleQ.data?.state}
            mutationError={runError ?? transition.error}
            busy={isRunning || transition.isPending}
            onTransition={(action) => transition.mutateAsync(action).then(() => undefined)}
          />
        </section>

        <section className="rounded-2xl border bg-white p-5">
          <h3 className="mb-3 text-lg font-semibold text-gray-900">Closed cycles</h3>
          {cyclesQ.error ? <p className="text-gray-600">Cycles could not be loaded. Use the retry button above.</p> : cyclesQ.isLoading ? <p>Loading cycles…</p> : closedCycles.length === 0 ? (
            <p className="text-gray-600">No closed cycles are waiting for a raffle run.</p>
          ) : (
            <ul className="space-y-3">
              {closedCycles.map((cycle) => (
                <li key={cycle.id} className="flex items-center justify-between rounded-lg border p-3">
                  <span>{cycle.cycle} · {cycle.count} registered</span>
                  <Button disabled={isRunning} isLoading={isRunning} onClick={() => void runRaffleAsync(cycle.id).catch(() => undefined)}>
                    Run raffle
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {runError && <div className="mt-3"><RequestError error={runError} /></div>}
        </section>

        <section className="rounded-2xl border bg-white p-5">
          {rafflesQ.error ? <p className="text-gray-600">Raffle results could not be loaded. Use the retry button above.</p> : resultRows.length === 0 ? (
            <p className="text-gray-600">No raffle results yet.</p>
          ) : <DataTable
              title="Raffle results"
              rows={resultRows}
              columns={[
                { key: "cycle", header: "Cycle", sortable: true },
                { key: "resident", header: "Resident", sortable: true },
                { key: "result", header: "Result", sortable: true },
                { key: "spot", header: "Spot", sortable: true },
              ]}
              searchableKeys={["cycle", "resident", "result", "spot"]}
            />}
        </section>

        <section className="rounded-2xl border bg-white p-5">
          {residentsQ.error ? <p className="text-gray-600">Resident records could not be loaded. Use the retry button above.</p> : residentRows.length === 0 ? (
            <p className="text-gray-600">No residents found.</p>
          ) : <DataTable<ResidentRow>
            title={loading ? "Residents (loading…)" : "Residents"}
            rows={residentRows}
            columns={[
              { key: "name", header: "Name", sortable: true },
              { key: "email", header: "Email", sortable: true },
              { key: "vehicle", header: "Vehicle", sortable: true },
            ]}
            searchableKeys={["name", "email", "vehicle"]}
            onRowClick={(r) => console.log("open resident", r)}
          />}
        </section>

        <section className="rounded-2xl border bg-white p-5">
          <h3 className="mb-3 text-lg font-semibold text-gray-900">
            Parking {loading ? "(loading…)" : ""}
          </h3>
          {spotsQ.error ? <p className="text-gray-600">Parking inventory could not be loaded. Use the retry button above.</p> : <ParkingGrid
            spots={spots}
            onSelect={(s) => console.log("clicked spot", s)}
          />}
        </section>
      </div>
    </AppShell>
  );
}
