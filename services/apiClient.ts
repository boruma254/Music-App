/**
 * Talks to the backend as the signed-in user. Every request carries the
 * session token from login; the backend works out who you are from it.
 */

export const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

const TOKEN_KEY = "authToken";
// Kept for screens that check "is someone signed in?" and show the name.
const USER_ID_KEY = "currentUserId";
const USER_NAME_KEY = "currentUserName";

/** Fired on window when the backend rejects the session (expired or logged out elsewhere). */
export const AUTH_EXPIRED_EVENT = "auth-expired";

export const session = {
  getToken(): string | null {
    if (typeof window === "undefined") return null;
    return localStorage.getItem(TOKEN_KEY);
  },

  getUserName(): string | null {
    if (typeof window === "undefined") return null;
    return localStorage.getItem(USER_NAME_KEY);
  },

  isSignedIn(): boolean {
    return !!this.getToken() && !!this.getUserName();
  },

  save(token: string, user: { id: string; name: string }) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_ID_KEY, user.id);
    localStorage.setItem(USER_NAME_KEY, user.name);
  },

  clear() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_ID_KEY);
    localStorage.removeItem(USER_NAME_KEY);
  },
};

/**
 * fetch() against the backend with the session token attached. If the
 * backend answers 401 the session is over: it's cleared here and
 * AUTH_EXPIRED_EVENT tells the app to show the login screen.
 */
export async function apiFetch(
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const token = session.getToken();
  const headers = new Headers(init.headers);

  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_URL}${path}`, { ...init, headers });

  // Only end the session this request was made with, not a newer login.
  if (response.status === 401 && token && session.getToken() === token) {
    session.clear();
    window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
  }

  return response;
}
