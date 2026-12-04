import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { TOKEN_KEY, authApi, setUnauthorizedHandler } from "./api";
import type { TokenResponse, User } from "./types";

const USER_KEY = "mealmic_user";
const EXPIRES_KEY = "mealmic_token_expires_at";

type AuthContextValue = {
  user: User | null;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, displayName: string) => Promise<void>;
  logout: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function clearStoredSession(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  localStorage.removeItem(EXPIRES_KEY);
}

function loadStoredUser(): User | null {
  const token = localStorage.getItem(TOKEN_KEY);
  const raw = localStorage.getItem(USER_KEY);
  const expiresAt = Number(localStorage.getItem(EXPIRES_KEY) ?? 0);
  if (!token || !raw || Date.now() >= expiresAt) {
    clearStoredSession();
    return null;
  }
  try {
    return JSON.parse(raw) as User;
  } catch {
    clearStoredSession();
    return null;
  }
}

function storeSession(t: TokenResponse): void {
  localStorage.setItem(TOKEN_KEY, t.access_token);
  localStorage.setItem(USER_KEY, JSON.stringify(t.user));
  localStorage.setItem(EXPIRES_KEY, String(Date.now() + t.expires_in * 1000));
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(loadStoredUser);
  const navigate = useNavigate();
  const location = useLocation();

  const logout = useCallback(() => {
    clearStoredSession();
    setUser(null);
    navigate("/login", { replace: true });
  }, [navigate]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearStoredSession();
      setUser(null);
      navigate("/login", { replace: true, state: { from: location.pathname, expired: true } });
    });
  }, [navigate, location.pathname]);

  const login = useCallback(async (email: string, password: string) => {
    const t = await authApi<TokenResponse>("/api/auth/login", { method: "POST", body: { email, password }, retry: true });
    storeSession(t);
    setUser(t.user);
  }, []);

  const register = useCallback(async (email: string, password: string, displayName: string) => {
    const t = await authApi<TokenResponse>("/api/auth/register", {
      method: "POST",
      body: { email, password, display_name: displayName },
    });
    storeSession(t);
    setUser(t.user);
  }, []);

  const value = useMemo(() => ({ user, login, register, logout }), [user, login, register, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react/only-export-components -- hook lives next to its provider
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
