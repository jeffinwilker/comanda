"use client";

import { useAuth } from "@/app/auth-context";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";

export function Navbar({ leadingAction }: { leadingAction?: ReactNode } = {}) {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  if (!user) return null;

  async function handleLogout() {
    setLoggingOut(true);
    await logout();
    router.push("/login");
  }

  return (
    <nav className="nav">
      <div className="nav-brand">
        {leadingAction}
        <img src="/logo.png" alt="MesaFy" className="nav-logo" />
      </div>
      <div className="nav-actions">
        <span className="nav-user">Olá, {user.name}</span>
        <button onClick={handleLogout} className="btn btn-ghost nav-logout" disabled={loggingOut}>
          {loggingOut ? "Saindo..." : "Sair"}
        </button>
      </div>
    </nav>
  );
}

