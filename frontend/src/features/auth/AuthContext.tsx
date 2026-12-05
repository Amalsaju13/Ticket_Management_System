import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  apiClient,
  extractApiError,
  REFRESH_STORAGE_KEY,
  TOKEN_STORAGE_KEY,
} from "../../api/client";
import type { DemoAccount, UserSummary } from "../../api/types";

interface AuthContextValue {
  user: UserSummary | null;
  demoAccounts: DemoAccount[];
  isLoading: boolean;
  isSwitching: boolean;
  authError: string | null;
  login: (username: string, password: string) => Promise<boolean>;
  switchDemoAccount: (username: string) => Promise<boolean>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const DEMO_PASSWORD = import.meta.env.VITE_DEMO_PASSWORD || "DemoPass@123";

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserSummary | null>(null);
  const [demoAccounts, setDemoAccounts] = useState<DemoAccount[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSwitching, setIsSwitching] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const login = useCallback(async (username: string, password: string): Promise<boolean> => {
    setIsSwitching(true);
    setAuthError(null);
    try {
      const response = await apiClient.post<{
        access: string;
        refresh: string;
        user: UserSummary;
      }>("/auth/login/", { username, password });

      localStorage.setItem(TOKEN_STORAGE_KEY, response.data.access);
      localStorage.setItem(REFRESH_STORAGE_KEY, response.data.refresh);
      setUser(response.data.user);
      return true;
    } catch (err) {
      setAuthError(extractApiError(err).message);
      return false;
    } finally {
      setIsSwitching(false);
    }
  }, []);

  const switchDemoAccount = useCallback(
    async (username: string): Promise<boolean> => {
      return login(username, DEMO_PASSWORD);
    },
    [login]
  );

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem(REFRESH_STORAGE_KEY);
    setUser(null);
  }, []);

  useEffect(() => {
    let active = true;

    const bootstrap = async () => {
      setIsLoading(true);
      try {
        const accountsRes = await apiClient.get<{ accounts: DemoAccount[] }>(
          "/auth/demo-accounts/"
        );
        if (!active) return;
        setDemoAccounts(accountsRes.data.accounts);

        const existingToken = localStorage.getItem(TOKEN_STORAGE_KEY);
        if (existingToken) {
          try {
            const meRes = await apiClient.get<UserSummary>("/auth/me/");
            if (active) {
              setUser(meRes.data);
              setIsLoading(false);
              return;
            }
          } catch {
            localStorage.removeItem(TOKEN_STORAGE_KEY);
            localStorage.removeItem(REFRESH_STORAGE_KEY);
          }
        }

        // Auto-authenticate as the primary Client POC demo account on first load
        const defaultAccount =
          accountsRes.data.accounts.find((a) => a.username === "chaitanya") ||
          accountsRes.data.accounts[0];
        if (defaultAccount) {
          const loginRes = await apiClient.post<{
            access: string;
            refresh: string;
            user: UserSummary;
          }>("/auth/login/", {
            username: defaultAccount.username,
            password: DEMO_PASSWORD,
          });
          if (active) {
            localStorage.setItem(TOKEN_STORAGE_KEY, loginRes.data.access);
            localStorage.setItem(REFRESH_STORAGE_KEY, loginRes.data.refresh);
            setUser(loginRes.data.user);
          }
        }
      } catch (err) {
        if (active) {
          setAuthError(extractApiError(err).message);
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    };

    bootstrap();
    return () => {
      active = false;
    };
  }, []);

  const value = useMemo(
    () => ({
      user,
      demoAccounts,
      isLoading,
      isSwitching,
      authError,
      login,
      switchDemoAccount,
      logout,
    }),
    [user, demoAccounts, isLoading, isSwitching, authError, login, switchDemoAccount, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
