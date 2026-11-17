export async function fetchAPI<T>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const res = await fetch(url, {
    ...options,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });

  if (!res.ok) {
    const problem = await res.json().catch(() => ({})) as {
      detail?: string;
      title?: string;
      message?: string;
      error?: { message?: string };
    };
    throw new Error(
      problem.detail || problem.message || problem.error?.message || problem.title || `Request failed: ${res.status}`,
    );
  }

  if (res.status === 204) return undefined as T;
  if (res.status === 205 || res.headers.get("content-length") === "0") return undefined as T;
  return res.json() as Promise<T>;
}
