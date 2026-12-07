import { User } from "@/types";
import { API_URL, session } from "./apiClient";

async function signIn(path: string, body: object, fallback: string) {
  const response = await fetch(`${API_URL}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || fallback);
  }

  session.save(data.token, data.user);
  return data.user as User;
}

export const authService = {
  /** Creates the account and signs straight in. */
  register(email: string, password: string, name: string): Promise<User> {
    return signIn(
      "/api/auth/register",
      { email, password, name },
      "Registration failed",
    );
  },

  login(email: string, password: string): Promise<User> {
    return signIn("/api/auth/login", { email, password }, "Login failed");
  },

  /** Forgets the session here at once, then ends it on the server. */
  async logout(): Promise<void> {
    const token = session.getToken();
    session.clear();

    if (token) {
      await fetch(`${API_URL}/api/auth/logout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
    }
  },
};
