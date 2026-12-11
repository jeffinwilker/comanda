"use client";

import { createContext, useContext, useEffect, useRef, useState, ReactNode } from "react";

export type UserRole = "ADMIN" | "GARCOM" | "COZINHA" | "CAIXA";

export interface AuthUser {
  id: string;
  name: string;
  role: UserRole;
  companyId: string;
  companyName?: string;
}

interface AuthContextType {
  user: AuthUser | null;
  loading: boolean;
  login: (companyCode: string, username: string, pin: string) => Promise<void>;
  logout: () => Promise<void>;
  getCompanyHeaders: (extra?: HeadersInit) => HeadersInit;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const sessionCheck = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    sessionCheck.current = controller;

    async function loadSession() {
      try {
        const res = await fetch("/api/auth/session", { cache: "no-store", signal: controller.signal });
        const currentUser: AuthUser | null = res.ok ? await res.json() : null;
        if (controller.signal.aborted) return;
        if (currentUser) localStorage.setItem("auth_user", JSON.stringify(currentUser));
        else localStorage.removeItem("auth_user");
        setUser(currentUser);
      } catch (error) {
        if (!controller.signal.aborted) console.error("Erro ao consultar sessão", error);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void loadSession();
    return () => controller.abort();
  }, []);

  const login = async (companyCode: string, username: string, pin: string) => {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin, companyCode, username }),
    });

    if (!res.ok) {
      const error = await res.json();
      throw new Error(error.error || "Credenciais inválidas");
    }

    const userData = await res.json();
    sessionCheck.current?.abort();
    localStorage.setItem("auth_user", JSON.stringify(userData));
    setUser(userData);
    setLoading(false);
  };

  const logout = async () => {
    sessionCheck.current?.abort();
    await fetch("/api/auth/logout", { method: "POST", keepalive: true }).catch(() => undefined);
    setUser(null);
    setLoading(false);
    localStorage.removeItem("auth_user");
  };

  const getCompanyHeaders = (extra: HeadersInit = {}) => {
    const headers = new Headers(extra);
    if (user?.companyId) headers.set("x-company-id", user.companyId);
    return headers;
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, getCompanyHeaders }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth deve ser usado dentro de AuthProvider");
  }
  return context;
}
