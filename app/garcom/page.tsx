"use client";

import { useAuth } from "@/app/auth-context";
import { ProtectedRoute } from "@/app/protected-route";
import Link from "next/link";
import { useEffect, useState } from "react";
import { WaiterShell } from "./waiter-shell";
import styles from "./waiter-shell.module.css";

interface Table {
  id: string;
  name: string;
  activeOrder?: { status: string } | null;
}

function GarcomPageContent() {
  const { user, getCompanyHeaders } = useAuth();
  const [tables, setTables] = useState<Table[]>([]);
  const [loading, setLoading] = useState(true);
  const statusLabels: Record<string, { label: string; className: string }> = {
    OPEN: { label: "Em aberto", className: "badge-warning" },
    SENT_TO_KITCHEN: { label: "Em preparação", className: "badge-warning" },
    READY: { label: "Pronto", className: "badge-info" },
    WAITING_PAYMENT: { label: "Aguardando pagamento", className: "badge-neutral" },
  };

  useEffect(() => {
    async function loadTables() {
      try {
        const res = await fetch("/api/tables", {
          cache: "no-store",
          headers: getCompanyHeaders(),
        });
        if (res.ok) {
          const data = await res.json();
          const sorted = Array.isArray(data)
            ? [...data].sort((a, b) =>
                String(a.name).localeCompare(String(b.name), "pt-BR", { numeric: true, sensitivity: "base" })
              )
            : data;
          setTables(sorted);
        }
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    }
    loadTables();
    const id = setInterval(loadTables, 4000);
    return () => clearInterval(id);
  }, [getCompanyHeaders]);

  return (
    <WaiterShell section="tables">
      <header className={`row-between ${styles.tableHeader}`}>
        <h1 className="page-title">Selecione uma mesa</h1>
        {user?.role === "GARCOM" && (
          <Link href="/garcom/faturamento" className={`btn btn-secondary ${styles.desktopRevenue}`}>
            Meu faturamento
          </Link>
        )}
      </header>

      {loading ? (
        <p className="muted" role="status">Carregando mesas…</p>
      ) : (
        <div className={`grid grid-five ${styles.tableGrid}`}>
          {tables.map((t) => (
            <Link key={t.id} href={`/garcom/mesa/${t.id}?userId=${user?.id}`} className="tile-link" prefetch={false}>
              <div className="tile-header">
                <div className="tile-title">{t.name}</div>
                {t.activeOrder ? (
                  <span
                    className={`badge tile-badge ${statusLabels[t.activeOrder.status]?.className || "badge-warning"}`}
                  >
                    {statusLabels[t.activeOrder.status]?.label || t.activeOrder.status}
                  </span>
                ) : (
                  <span className="badge badge-success tile-badge">Livre</span>
                )}
              </div>
              <div className="tile-meta">{t.activeOrder ? "Ver comanda" : "Abrir comanda"}</div>
            </Link>
          ))}
        </div>
      )}
    </WaiterShell>
  );
}

export default function GarcomPage() {
  return (
    <ProtectedRoute requiredRoles={["GARCOM", "ADMIN"]}>
      <GarcomPageContent />
    </ProtectedRoute>
  );
}
