export type ApiMode = "backend" | "mock";

let selectedMode: ApiMode = "mock";

export function setApiMode(mode: ApiMode) {
  selectedMode = mode;
}

export function getApiMode(): ApiMode {
  return selectedMode;
}

/** Select once at boot so a session never switches between real and mock identity. */
export async function detectApiMode(
  mode: string,
  probe: typeof fetch = fetch,
): Promise<ApiMode> {
  if (mode !== "development") return "backend";
  try {
    const response = await probe("/api/v1/health", { credentials: "include" });
    if (!response.ok) return "mock";
    const health = (await response.json()) as { status?: string; database?: string };
    return health.status === "ok" && health.database === "ok" ? "backend" : "mock";
  } catch {
    return "mock";
  }
}
