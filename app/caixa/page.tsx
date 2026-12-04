"use client";

import type { PaymentMethod } from "@prisma/client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Navbar } from "@/app/navbar";
import { PaymentMethodPicker } from "@/app/payment-method-picker";
import { ProtectedRoute } from "@/app/protected-route";
import { useAuth } from "@/app/auth-context";

type PrintJob = {
  id: string;
  orderId: string;
  order: {
    table: { name: string };
    code?: string | null;
    totalCents?: number | null;
    items?: unknown[];
    paymentMethod?: PaymentMethod | null;
    serviceEnabled: boolean;
  };
};

function CaixaPageContent() {
  const { getCompanyHeaders } = useAuth();
  const [pendingJobs, setPendingJobs] = useState<PrintJob[]>([]);
  const [closedJobs, setClosedJobs] = useState<PrintJob[]>([]);
  const [tab, setTab] = useState<"pending" | "closed">("pending");
  const [savingPayments, setSavingPayments] = useState<Partial<Record<string, PaymentMethod>>>({});
  const loadVersion = useRef(0);

  const load = useCallback(async (signal?: AbortSignal) => {
    const version = ++loadVersion.current;
    try {
      const [pendingRes, closedRes] = await Promise.all([
        fetch("/api/printjobs?status=PENDING", { cache: "no-store", headers: getCompanyHeaders(), signal }),
        fetch("/api/printjobs?status=PRINTED", { cache: "no-store", headers: getCompanyHeaders(), signal }),
      ]);
      if (!pendingRes.ok || !closedRes.ok) return;
      const [pending, closed] = await Promise.all([pendingRes.json(), closedRes.json()]);
      if (signal?.aborted || version !== loadVersion.current) return;
      setPendingJobs(pending);
      setClosedJobs(closed);
    } catch (error) {
      if (!signal?.aborted) console.error("Erro ao atualizar os pedidos do caixa", error);
    }
  }, [getCompanyHeaders]);

  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => load(controller.signal);
    const initialLoad = setTimeout(refresh, 0);
    const interval = setInterval(refresh, 3000);
    return () => {
      clearTimeout(initialLoad);
      clearInterval(interval);
      controller.abort();
    };
  }, [load]);

  async function updatePayment(orderId: string, paymentMethod: PaymentMethod) {
    if (savingPayments[orderId]) return;
    setSavingPayments((current) => ({ ...current, [orderId]: paymentMethod }));
    try {
      const res = await fetch(`/api/orders/${orderId}/payment`, {
        method: "PATCH",
        headers: getCompanyHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ paymentMethod }),
      });
      if (!res.ok) throw new Error((await res.text()) || "Erro ao atualizar a forma de pagamento");

      // Discard any poll started before the payment was saved.
      loadVersion.current++;
      const updateJobs = (jobs: PrintJob[]) => jobs.map((job) => (
        job.orderId === orderId ? { ...job, order: { ...job.order, paymentMethod } } : job
      ));
      setPendingJobs(updateJobs);
      setClosedJobs(updateJobs);
    } catch (error) {
      alert(error instanceof Error ? error.message : "Erro ao atualizar a forma de pagamento");
    } finally {
      setSavingPayments((current) => {
        const next = { ...current };
        delete next[orderId];
        return next;
      });
    }
  }

  async function closeAndPrint(printJobId: string, orderId: string) {
    const res = await fetch(`/api/printjobs/${printJobId}/printed`, {
      method: "POST",
      headers: getCompanyHeaders(),
    });
    if (!res.ok) {
      const message = await res.text();
      alert(message || "Erro ao fechar pedido");
      return;
    }
    await load();
    window.open(`/print/order?orderId=${orderId}`, "_blank");
  }

  async function updateService(orderId: string, enabled: boolean) {
    const res = await fetch(`/api/orders/${orderId}/service`, {
      method: "PATCH",
      headers: getCompanyHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ enabled }),
    });
    if (!res.ok) {
      alert(await res.text());
      return;
    }
    await load();
  }

  return (
    <>
      <Navbar />
      <main className="page">
        <h1 className="page-title">Caixa</h1>
        <p className="page-subtitle">Contas pendentes para finalizar.</p>

        <div className="row section">
          <button
            onClick={() => setTab("pending")}
            className={`btn ${tab === "pending" ? "btn-primary" : "btn-ghost"}`}
          >
            Aguardando
          </button>
          <button
            onClick={() => setTab("closed")}
            className={`btn ${tab === "closed" ? "btn-primary" : "btn-ghost"}`}
          >
            Fechados
          </button>
        </div>

        {tab === "pending" && pendingJobs.length === 0 ? (
          <div className="status-note">Sem contas pendentes!</div>
        ) : null}

        {tab === "closed" && closedJobs.length === 0 ? (
          <div className="status-note">Sem pedidos fechados!</div>
        ) : null}

        <div className="grid grid-auto section">
          {(tab === "pending" ? pendingJobs : closedJobs).map((j) => (
            <div key={j.id} className="card">
              <div className="row-between">
                <div>
                  <h3 style={{ margin: 0 }}>{j.order.table.name}</h3>
                  {j.order.code ? <div className="muted">Código: {j.order.code}</div> : null}
                </div>
                <span className={`badge ${tab === "pending" ? "badge-warning" : "badge-success"}`}>
                  {tab === "pending" ? "Aguardando" : "Fechado"}
                </span>
              </div>

              <div className="card section">
                <div className="row-between">
                  <span>Total</span>
                  <strong>
                    R$ {((j.order.totalCents || 0) / 100).toFixed(2).replace(".", ",")}
                  </strong>
                </div>
                <div className="muted" style={{ fontSize: "0.8rem", marginTop: 4 }}>
                  {j.order.items?.length || 0} item(ns)
                </div>

                <div className="section">
                  <PaymentMethodPicker
                    value={savingPayments[j.orderId] ?? j.order.paymentMethod}
                    onChange={(method) => updatePayment(j.orderId, method)}
                    disabled={Boolean(savingPayments[j.orderId])}
                  />
                </div>
              </div>

              <div className="stack">
                {tab === "pending" ? (
                  <button
                    onClick={() => closeAndPrint(j.id, j.orderId)}
                    className="btn btn-secondary"
                    disabled={Boolean(savingPayments[j.orderId]) || !j.order.paymentMethod}
                  >
                    Fechar pedido
                  </button>
                ) : (
                  <>
                    <label className="row">
                      <input
                        type="checkbox"
                        checked={Boolean(j.order.serviceEnabled)}
                        onChange={(e) => updateService(j.orderId, e.target.checked)}
                      />
                      <span>Incluir taxa de serviço (10%)</span>
                    </label>
                    <div className="row">
                      <button
                        onClick={() => window.open(`/print/order?orderId=${j.orderId}`, "_blank")}
                        className="btn btn-secondary"
                      >
                        Ver cupom
                      </button>
                      <button
                        onClick={() => window.open(`/print/order?orderId=${j.orderId}`, "_blank")}
                        className="btn btn-ghost"
                      >
                        Baixar PDF
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </main>
    </>
  );
}

export default function CaixaPage() {
  return (
    <ProtectedRoute requiredRoles={["CAIXA", "ADMIN"]}>
      <CaixaPageContent />
    </ProtectedRoute>
  );
}
