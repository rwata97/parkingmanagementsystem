export const SESSION_COOKIE = "better-auth.session_token";

export function setSessionCookie(token: string) {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; SameSite=Lax; HttpOnly`;
}

export function clearSessionCookie() {
  return `${SESSION_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax; HttpOnly`;
}

export function hasTrustedOrigin(request: Request) {
  return request.headers.get("origin") === new URL(request.url).origin;
}

export async function readBody<T>(request: Request): Promise<T | null> {
  try {
    return await request.json() as T;
  } catch {
    return null;
  }
}
