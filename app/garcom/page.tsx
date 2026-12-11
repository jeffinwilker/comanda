"use client";

import { useAuth } from "@/app/auth-context";
import { ProtectedRoute } from "@/app/protected-route";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { WaiterShell } from "./waiter-shell";
import styles from "./waiter-shell.module.css";

interface Table {
  id: string;
  name: string;
  activeOrder: { status: keyof typeof statusLabels } | null;
}

const statusLabels = {
  OPEN: { label: "Em aberto", className: "badge-warning" },
  SENT_TO_KITCHEN: { label: "Em preparação", className: "badge-warning" },
  READY: { label: "Pronto", className: "badge-info" },
  WAITING_PAYMENT: { label: "Aguardando pagamento", className: "badge-neutral" },
};

function GarcomPageContent() {
  const { user, getCompanyHeaders } = useAuth();
  const router = useRouter();
  const [tables, setTables] = useState<Table[]>([]);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function loadTables() {
      try {
        const res = await fetch("/api/tables", {
          cache: "no-store",
          headers: getCompanyHeaders(),
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (res.status === 401) {
          router.replace("/login");
          return;
        }
        if (!res.ok) throw new Error(res.status === 403 ? await res.text() : "Erro ao carregar mesas.");
        const data: Table[] = await res.json();
        if (controller.signal.aborted) return;
        data.sort((a, b) => a.name.localeCompare(b.name, "pt-BR", { numeric: true, sensitivity: "base" }));
        setTables(data);
        setLoaded(true);
        setError(null);
      } catch (error) {
        if (!controller.signal.aborted) {
          // fetch só lança TypeError quando não alcança o servidor (sem rede).
          const offline = error instanceof TypeError;
          setError(offline ? "Sem conexão com o servidor." : error instanceof Error ? error.message : "Erro ao carregar mesas.");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    loadTables();
    const id = setInterval(loadTables, 4000);
    return () => {
      controller.abort();
      clearInterval(id);
    };
  }, [getCompanyHeaders, router]);

  return (
    <WaiterShell section="tables">
      <header className={`row-between ${styles.tableHeader}`}>
        <h1 className="page-title">Selecione uma mesa</h1>
        {user?.role === "GARCOM" && (
          <Link href="/garcom/faturamento" className={`btn btn-secondary ${styles.desktopRevenue}`}>
            Meu faturamento
          </Link>
        )}
        {user?.role === "ADMIN" && <Link href="/admin" className="btn btn-ghost">Voltar ao painel</Link>}
      </header>

      {user?.role === "GARCOM" && (
        <p className="muted">Mesas em atendimento por outros garçons não aparecem aqui.</p>
      )}

      {/* Depois da primeira carga, uma falha de rede mantém a última lista na tela. */}
      {loaded && error && <p className="muted" role="status">{error} Tentando novamente…</p>}

      {loading ? (
        <p className="muted" role="status">Carregando mesas…</p>
      ) : error && !loaded ? (
        <p role="alert">{error} Tentando novamente…</p>
      ) : tables.length === 0 ? (
        <p className="muted" role="status">Nenhuma mesa disponível no momento.</p>
      ) : (
        <div className={`grid grid-five ${styles.tableGrid}`}>
          {tables.map((table) => {
            const status = table.activeOrder && statusLabels[table.activeOrder.status];
            return (
              <Link key={table.id} href={`/garcom/mesa/${table.id}`} className="tile-link" prefetch={false}>
                <div className="tile-header">
                  <div className="tile-title">{table.name}</div>
                  <span className={`badge tile-badge ${status?.className ?? "badge-success"}`}>
                    {status?.label ?? "Livre"}
                  </span>
                </div>
                <div className="tile-meta">{table.activeOrder ? "Ver comanda" : "Abrir comanda"}</div>
              </Link>
            );
          })}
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
