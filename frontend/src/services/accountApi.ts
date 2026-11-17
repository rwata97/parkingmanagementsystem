import { fetchAPI } from "@/lib/fetchAPI";

export type Role = "ADMIN" | "RESIDENT";
export type AccountUser = { id: string; name: string; email: string; role: Role };
export type VehicleDetails = { type: "car" | "motorcycle" | "bicycle"; plate: string };
export type AuthResult = {
  token?: string;
  role: Role;
  userId: string;
  name: string;
  vehicle?: VehicleDetails;
};

type BetterAuthResponse = { token?: string | null; user: AccountUser };
type BetterAuthSession = { session: Record<string, unknown>; user: AccountUser };

function normalizeAuthResponse(response: BetterAuthResponse, vehicle?: VehicleDetails): AuthResult {
  return {
    token: response.token ?? undefined,
    role: response.user.role,
    userId: response.user.id,
    name: response.user.name,
    ...(vehicle ? { vehicle } : {}),
  };
}

async function saveVehicle(vehicle: VehicleDetails): Promise<VehicleDetails> {
  return fetchAPI<VehicleDetails>("/api/v1/account/vehicle", {
    method: "PUT",
    body: JSON.stringify(vehicle),
  });
}

/** One frontend service contract for live API requests and MSW-backed requests. */
export const accountApi = {
  async currentUser(): Promise<AccountUser | null> {
    const session = await fetchAPI<BetterAuthSession | null>("/api/v1/auth/get-session");
    return session?.user ?? null;
  },

  async signIn(input: { email: string; password: string }): Promise<AuthResult> {
    const response = await fetchAPI<BetterAuthResponse>("/api/v1/auth/sign-in/email", {
      method: "POST",
      body: JSON.stringify(input),
    });
    return normalizeAuthResponse(response);
  },

  async signUp(input: {
    name: string;
    email: string;
    password: string;
    vehicle?: VehicleDetails;
  }): Promise<AuthResult> {
    const { vehicle, ...credentials } = input;
    const response = await fetchAPI<BetterAuthResponse>("/api/v1/auth/sign-up/email", {
      method: "POST",
      body: JSON.stringify(credentials),
    });
    if (vehicle) await saveVehicle(vehicle);
    return normalizeAuthResponse(response, vehicle);
  },

  async signOut(): Promise<void> {
    await fetchAPI<{ success: boolean }>("/api/v1/auth/sign-out", { method: "POST" });
  },

  async deleteAccount(currentPassword: string): Promise<void> {
    await fetchAPI<void>("/api/v1/account", {
      method: "DELETE",
      body: JSON.stringify({ currentPassword }),
    });
  },

  saveVehicle,
};
