"use client";

import { useAuth } from "@/app/auth-context";
import { FloatingNavigation } from "@/app/floating-navigation";
import { Navbar } from "@/app/navbar";
import Link from "next/link";
import type { ReactNode } from "react";
import styles from "./waiter-shell.module.css";

type WaiterShellProps = {
  section: "tables" | "order" | "revenue";
  children: ReactNode;
  action?: ReactNode;
  narrow?: boolean;
  className?: string;
};

export function WaiterShell({ section, children, action, narrow, className }: WaiterShellProps) {
  const { user } = useAuth();
  const showNavigation = user?.role === "GARCOM";
  const pageClasses = ["page", narrow && "page-narrow", showNavigation && styles.withNavigation, className];

  return (
    <>
      <Navbar />
      <main className={pageClasses.filter(Boolean).join(" ")}>
        {children}
      </main>
      {showNavigation && (
        <FloatingNavigation label="Atalhos do garçom">
          <Link href="/garcom" aria-current={section === "tables" ? "page" : section === "order" ? "location" : undefined}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <rect x="3" y="5" width="18" height="14" rx="2" />
              <path d="M3 10h18M9 5v14M15 5v14" />
            </svg>
            Mesas
          </Link>
          {action}
          <Link href="/garcom/faturamento" aria-current={section === "revenue" ? "page" : undefined}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M4 20V10M12 20V4M20 20V14M3 20h18" />
            </svg>
            Faturamento
          </Link>
        </FloatingNavigation>
      )}
    </>
  );
}
