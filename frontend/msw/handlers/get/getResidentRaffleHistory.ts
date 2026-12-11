import { http, HttpHandler, HttpResponse } from "msw";
import * as Raffles from "../../../_mocks_/raffles";

function getUserIdFromRequest(
  request: Request,

  cookies: Record<string, string>
): string | null {
  let token: string | null = null;

  token = cookies["better-auth.session_token"] ?? null;

  if (!token) return null;

  try {
    const [uid] = atob(token).split(":");

    return uid || null;
  } catch {
    return null;
  }
}

export const getResidentRaffleHistory: HttpHandler = http.get(
  "/api/resident/raffle-history",

  async ({ request, cookies }) => {
    let userId = getUserIdFromRequest(request, cookies);

    // In backend mode this legacy, still-mocked workflow can use the live
    // Better Auth session without trusting a resident ID from the request.
    if (!userId && cookies["better-auth.session_token"]) {
      try {
        const sessionResponse = await fetch(new URL("/api/v1/auth/get-session", request.url), {
          headers: { cookie: request.headers.get("cookie") ?? "" },
        });
        const session = await sessionResponse.json() as { user?: { id?: string } } | null;
        userId = session?.user?.id ?? null;
      } catch {
        userId = null;
      }
    }

    if (!userId) {
      return HttpResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    try {
      const rows = await Raffles.historyByResident(userId);

      return HttpResponse.json(rows, { status: 200 });
    } catch (error: unknown) {
      return HttpResponse.json(
        { message: error instanceof Error ? error.message : "Failed to load history" },

        { status: 500 }
      );
    }
  }
);
