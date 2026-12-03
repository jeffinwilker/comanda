"use client";

import { Navbar } from "@/app/navbar";
import { ProtectedRoute } from "@/app/protected-route";
import type { WaiterRevenue, WaiterRevenueFilter } from "@/lib/waiter-revenue";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import styles from "./revenue.module.css";

const periods = [
  { value: "today", label: "Hoje" },
  { value: "week", label: "Esta semana" },
  { value: "month", label: "Este mês" },
  { value: "custom", label: "Personalizado" },
] as const;

const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const number = new Intl.NumberFormat("pt-BR");

type ReportResult =
  | { filter: WaiterRevenueFilter; data: WaiterRevenue }
  | { filter: WaiterRevenueFilter; error: string; signIn: boolean };

function displayDate(date: string) {
  return date.split("-").reverse().join("/");
}

function RevenueContent() {
  const [filter, setFilter] = useState<WaiterRevenueFilter>({ period: "today" });
  const [editingCustom, setEditingCustom] = useState(false);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [result, setResult] = useState<ReportResult | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function loadRevenue() {
      const defaultError = "Falha ao consultar seu faturamento. Tente novamente.";
      let nextResult: ReportResult;
      try {
        const response = await fetch("/api/garcom/faturamento", {
          method: "POST",
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(filter),
          signal: controller.signal,
        });
        if (response.ok) {
          nextResult = { filter, data: await response.json() };
        } else {
          const body = await response.json().catch(() => null);
          nextResult = { filter, error: body?.error || defaultError, signIn: response.status === 401 };
        }
      } catch {
        nextResult = { filter, error: defaultError, signIn: false };
      }

      if (!controller.signal.aborted) setResult(nextResult);
    }

    void loadRevenue();
    return () => controller.abort();
  }, [filter]);

  const current = result?.filter === filter ? result : null;
  const revenue = current && "data" in current ? current.data : null;
  const activePeriod = editingCustom ? "custom" : filter.period;

  function selectPeriod(period: WaiterRevenueFilter["period"]) {
    if (period === "custom") {
      if (revenue && !startDate && !endDate) {
        setStartDate(revenue.range.start);
        setEndDate(revenue.range.end);
      }
      setEditingCustom(true);
      return;
    }

    setEditingCustom(false);
    setFilter({ period });
  }

  function applyCustomPeriod(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFilter({ period: "custom", startDate, endDate });
  }

  const metrics = revenue && [
    { label: "Faturamento", value: currency.format(revenue.totalCents / 100) },
    { label: "Comandas fechadas", value: number.format(revenue.orderCount) },
    { label: "Taxa de serviço", value: currency.format(revenue.serviceCents / 100) },
    { label: "Ticket médio", value: currency.format(revenue.averageCents / 100) },
  ];

  return (
    <>
      <Navbar />
      <main className="page page-narrow">
        <Link href="/garcom" className="back-link">← Voltar para mesas</Link>
        <h1 className="page-title">Meu faturamento</h1>
        <p className="page-subtitle">Resumo das comandas fechadas vinculadas a você.</p>

        <section className={`card ${styles.filters}`} aria-label="Filtro por período">
          <div className={styles.periods} role="group" aria-label="Período do faturamento">
            {periods.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                className="btn btn-ghost"
                aria-pressed={activePeriod === value}
                onClick={() => selectPeriod(value)}
              >
                {label}
              </button>
            ))}
          </div>

          {editingCustom && (
            <form className={styles.dates} onSubmit={applyCustomPeriod}>
              <label className="field">
                <span className="label">Data inicial</span>
                <input
                  type="date"
                  className="input"
                  value={startDate}
                  onChange={(event) => setStartDate(event.target.value)}
                  required
                />
              </label>
              <label className="field">
                <span className="label">Data final</span>
                <input
                  type="date"
                  className="input"
                  value={endDate}
                  min={startDate || undefined}
                  onChange={(event) => setEndDate(event.target.value)}
                  required
                />
              </label>
              <button type="submit" className="btn btn-secondary">Aplicar período</button>
            </form>
          )}
        </section>

        {!current && <p className="muted section" role="status">Carregando faturamento…</p>}
        {current && "error" in current && (
          <div className="card card-soft section stack">
            <p role="alert">{current.error}</p>
            {current.signIn ? (
              <Link href="/login" className="btn btn-secondary">Entrar novamente</Link>
            ) : (
              <button type="button" className="btn btn-ghost" onClick={() => setFilter({ ...filter })}>
                Tentar novamente
              </button>
            )}
          </div>
        )}
        {revenue && metrics && (
          <section className="section stack" aria-label="Resumo do período" aria-live="polite">
            <h2 className={styles.range}>
              {displayDate(revenue.range.start)}
              {revenue.range.start !== revenue.range.end && ` a ${displayDate(revenue.range.end)}`}
            </h2>
            <dl className={styles.metrics}>
              {metrics.map(({ label, value }, index) => (
                <div key={label} className={`card ${styles.metric}${index === 0 ? " card-strong" : ""}`}>
                  <dt className="label">{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            {revenue.orderCount === 0 && <p className="muted">Nenhuma comanda fechada nesse período.</p>}
          </section>
        )}
      </main>
    </>
  );
}

export default function RevenuePage() {
  return (
    <ProtectedRoute requiredRoles={["GARCOM"]}>
      <RevenueContent />
    </ProtectedRoute>
  );
}
