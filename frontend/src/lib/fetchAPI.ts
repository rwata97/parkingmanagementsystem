export type ApiValidationError = { path: string; code: string; message: string };
export type ProblemDetails = {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  instance?: string;
  code?: string;
  errors?: ApiValidationError[];
};

const apiBaseUrl = import.meta.env.VITE_API_URL?.replace(/\/$/, "") ?? "";

export class ApiError extends Error {
  readonly type?: string;
  readonly status: number;
  readonly detail?: string;
  readonly instance?: string;
  readonly code?: string;
  readonly errors?: ApiValidationError[];

  constructor(problem: ProblemDetails, status: number) {
    super(problem.detail || problem.title || `Request failed (${status}).`);
    this.name = "ApiError";
    this.type = problem.type;
    this.status = problem.status ?? status;
    this.detail = problem.detail;
    this.instance = problem.instance;
    this.code = problem.code;
    this.errors = problem.errors;
  }
}

export async function fetchAPI<T>(url: string, options: RequestInit = {}): Promise<T> {
  let res: Response;
  const requestUrl = apiBaseUrl && url.startsWith("/") ? `${apiBaseUrl}${url}` : url;
  try {
    res = await fetch(requestUrl, {
      ...options,
      credentials: "include",
      headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    });
  } catch {
    throw new ApiError({ type: "urn:parking-management:problem:network-error", title: "Connection failed", detail: "Unable to reach the server. Check your connection and try again." }, 0);
  }

  if (!res.ok) {
    const body = await res.json().catch(() => null) as ProblemDetails | null;
    const problem = body && typeof body === "object" ? body : { title: `Request failed (${res.status})`, status: res.status };
    throw new ApiError(problem, res.status);
  }
  if (res.status === 204 || res.status === 205 || res.headers.get("content-length") === "0") return undefined as T;
  try {
    return await res.json() as T;
  } catch {
    throw new ApiError({ type: "urn:parking-management:problem:invalid-response", title: "Unexpected server response", detail: "The server response could not be read. Try again." }, res.status);
  }
}
