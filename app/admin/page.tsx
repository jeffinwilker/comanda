"use client";
import { ProtectedRoute } from "@/app/protected-route";
import { getMonthRange, getPresetRange, type DateRange } from "@/lib/date-range";
import Link from "next/link";
import { useState, useEffect, useRef } from "react";
import { AdminShell, type AdminSection } from "./admin-shell";
import styles from "./admin.module.css";
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  Cell,
} from "recharts";

function buildCompanyHeaders(extra: HeadersInit = {}) {
  const headers = new Headers(extra);
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem("auth_user");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.companyId) {
          headers.set("x-company-id", parsed.companyId);
        }
      }
    } catch {
      // ignore parse issues
    }
  }
  return headers;
}

function authFetch(input: RequestInfo | URL, init: RequestInit = {}) {
  return fetch(input, { ...init, headers: buildCompanyHeaders(init.headers || {}) });
}

function AdminDashboardContent() {
  const [section, setSection] = useState<AdminSection>("home");
  const [companyLogo, setCompanyLogo] = useState<string | null>(null);
  const [companyName, setCompanyName] = useState<string>("");

  useEffect(() => {
    let active = true;
    async function loadCompany() {
      try {
        const res = await authFetch("/api/company");
        if (!res.ok) return;
        const data = await res.json();
        if (active) {
          setCompanyLogo(data?.logoUrl || null);
          setCompanyName(data?.name || "");
        }
      } catch (error) {
        console.error(error);
      }
    }
    loadCompany();
    const handleCompanyUpdated = () => loadCompany();
    window.addEventListener("company-updated", handleCompanyUpdated);
    return () => {
      active = false;
      window.removeEventListener("company-updated", handleCompanyUpdated);
    };
  }, []);

  return (
    <AdminShell section={section} onNavigate={setSection} companyLogo={companyLogo} companyName={companyName}>
      {section === "home" && <DashboardHome companyName={companyName} />}
      {section === "relatorios" && <RelatoriosSection />}
      {section === "products" && <ProductsSection />}
      {section === "categories" && <CategoriesSection />}
      {section === "settings" && <CompanySettingsSection />}
      {section === "tables" && <TablesSection />}
      {section === "users" && <UsersSection />}
      {section === "caixa" && <ClosedOrdersSection />}
    </AdminShell>
  );
}

type DashboardStats = {
  totalOrders: number;
  closedOrders: number;
  totalCents: number;
  averageOrderValue: number;
  totalProducts: number;
  totalTables: number;
  totalUsers: number;
};

type Metric = { label: string; value: number | string; highlighted?: boolean };

const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

function formatCurrency(cents: number) {
  return currency.format(cents / 100);
}

function MetricCards({ items, registry = false }: { items: Metric[]; registry?: boolean }) {
  return (
    <dl className={`${styles.metrics}${registry ? ` ${styles.registryMetrics}` : ""}`}>
      {items.map(({ label, value, highlighted }) => (
        <div key={label} className={`card ${styles.metric}${highlighted ? " card-strong" : ""}`}>
          <dt className="label">{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function DashboardHome({ companyName }: { companyName: string }) {
  const [stats, setStats] = useState<DashboardStats | null>(null);

  useEffect(() => {
    async function loadStats() {
      try {
        const [ordersRes, productsRes, tablesRes, usersRes] = await Promise.all([
          authFetch("/api/orders").catch(() => null),
          authFetch("/api/products").catch(() => null),
          authFetch("/api/tables").catch(() => null),
          authFetch("/api/users").catch(() => null),
        ]);

        const orders = ordersRes && ordersRes.ok ? await ordersRes.json() : [];
        const products = productsRes && productsRes.ok ? await productsRes.json() : [];
        const tables = tablesRes && tablesRes.ok ? await tablesRes.json() : [];
        const users = usersRes && usersRes.ok ? await usersRes.json() : [];

        const orderList: { status: string; totalCents?: number | null }[] = Array.isArray(orders) ? orders : [];
        const totalCents = orderList.reduce((total, order) => total + (order.totalCents || 0), 0);
        const closedOrders = orderList.filter((order) => order.status === "CLOSED").length;
        const avgOrderValue = closedOrders > 0 ? Math.round(totalCents / closedOrders) : 0;

        setStats({
          totalOrders: orderList.length,
          totalCents,
          averageOrderValue: avgOrderValue,
          totalProducts: Array.isArray(products) ? products.length : 0,
          totalTables: Array.isArray(tables) ? tables.length : 0,
          totalUsers: Array.isArray(users) ? users.length : 0,
          closedOrders,
        });
      } catch (e) {
        console.error(e);
        setStats({
          totalOrders: 0,
          totalCents: 0,
          averageOrderValue: 0,
          totalProducts: 0,
          totalTables: 0,
          totalUsers: 0,
          closedOrders: 0,
        });
      }
    }

    loadStats();
  }, []);

  return (
    <div className={styles.dashboard}>
      <header>
        <h1 className="page-title">Visão geral</h1>
        {companyName && <p className="muted">{companyName}</p>}
      </header>

      {!stats ? (
        <p className="muted" role="status">Carregando dados...</p>
      ) : (
        <>
          <section className={styles.summaryGroup} aria-labelledby="admin-sales-title">
            <h2 id="admin-sales-title">Vendas</h2>
            <MetricCards items={[
              { label: "Receita total", value: formatCurrency(stats.totalCents), highlighted: true },
              { label: "Ticket médio", value: formatCurrency(stats.averageOrderValue) },
              { label: "Total de pedidos", value: stats.totalOrders },
              { label: "Pedidos fechados", value: stats.closedOrders },
            ]} />
          </section>

          <section className={styles.summaryGroup} aria-labelledby="admin-registry-title">
            <h2 id="admin-registry-title">Cadastros</h2>
            <MetricCards registry items={[
              { label: "Produtos", value: stats.totalProducts },
              { label: "Mesas", value: stats.totalTables },
              { label: "Usuários", value: stats.totalUsers },
            ]} />
          </section>
        </>
      )}
    </div>
  );
}

const reportPresets = [
  ["today", "Hoje"],
  ["week", "Semana"],
  ["lastWeek", "Semana passada"],
  ["month", "Mês atual"],
  ["lastMonth", "Mês passado"],
] as const;

type ReportPreset = (typeof reportPresets)[number][0];

function ReportPeriodActions({ onSelect }: { onSelect: (preset: ReportPreset) => void }) {
  return (
    <div className={styles.periodActions} role="group" aria-label="Períodos rápidos">
      {reportPresets.map(([value, label]) => (
        <button key={value} type="button" onClick={() => onSelect(value)} className="btn btn-ghost">
          {label}
        </button>
      ))}
    </div>
  );
}

function RelatoriosSection() {
  const [tab, setTab] = useState<"resumo" | "historico" | "produtos">("resumo");
  const [report, setReport] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const [year, setYear] = useState(new Date().getFullYear());
  const [summaryStartDate, setSummaryStartDate] = useState(() => getMonthRange(new Date().getFullYear(), new Date().getMonth() + 1).start);
  const [summaryEndDate, setSummaryEndDate] = useState(() => getMonthRange(new Date().getFullYear(), new Date().getMonth() + 1).end);

  function money(cents: number) {
    return (cents / 100).toFixed(2).replace(".", ",");
  }

  async function loadReport(startDate: string, endDate: string) {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.append("startDate", startDate);
      params.append("endDate", endDate);
      const res = await authFetch(`/api/reports?${params}`);
      if (!res.ok) {
        throw new Error("Erro ao carregar relatorio");
      }
      const data = await res.json();
      setReport(data);
    } catch (e: any) {
      console.error(e);
      setError(e?.message || "Erro desconhecido");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadReport(summaryStartDate, summaryEndDate);
  }, [summaryStartDate, summaryEndDate]);

  function applySummaryRange(range: DateRange) {
    const [sy, sm] = range.start.split("-").map(Number);
    setYear(sy);
    setMonth(sm);
    setSummaryStartDate(range.start);
    setSummaryEndDate(range.end);
  }

  return (
    <div>
      <h1 className="page-title">Relatórios de vendas</h1>
      <div className={`section ${styles.reportTabs}`} role="group" aria-label="Tipos de relatório">
        <button type="button" aria-pressed={tab === "resumo"} onClick={() => setTab("resumo")} className="btn btn-ghost">
          Resumo
        </button>
        <button type="button" aria-pressed={tab === "historico"} onClick={() => setTab("historico")} className="btn btn-ghost">
          Histórico
        </button>
        <button type="button" aria-pressed={tab === "produtos"} onClick={() => setTab("produtos")} className="btn btn-ghost">
          Produtos vendidos
        </button>
      </div>

      {tab === "resumo" && (
        <div>
          <section className={`card section ${styles.reportFilters}`} aria-label="Filtros do resumo">
            <div className={styles.filterFields}>
              <label className="field">
                <span className="label">Mês</span>
                <select
                  value={month}
                  onChange={(e) => {
                    const nextMonth = parseInt(e.target.value);
                    applySummaryRange(getMonthRange(year, nextMonth));
                  }}
                  className="select"
                >
                  {Array.from({ length: 12 }, (_, i) => (
                    <option key={i + 1} value={i + 1}>
                      {new Date(year, i).toLocaleDateString("pt-BR", { month: "long" })}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="label">Ano</span>
                <select
                  value={year}
                  onChange={(e) => {
                    const nextYear = parseInt(e.target.value);
                    applySummaryRange(getMonthRange(nextYear, month));
                  }}
                  className="select"
                >
                  {[2024, 2025, 2026].map((y) => (
                    <option key={y} value={y}>{y}</option>
                  ))}
                </select>
              </label>
            </div>
            <ReportPeriodActions onSelect={(preset) => applySummaryRange(getPresetRange(preset))} />
          </section>

          {loading ? (
            <p className="muted">Carregando relatórios...</p>
          ) : error || !report ? (
            <div className="card card-soft">{error || "Erro ao carregar dados"}</div>
          ) : (
            <>
              <MetricCards items={[
                { label: "Receita total", value: formatCurrency(report.summary.totalCents), highlighted: true },
                { label: "Total de pedidos", value: report.summary.totalOrders },
                { label: "Ticket médio", value: formatCurrency(report.summary.averageOrderValue) },
              ]} />

            {report.salesByDay && report.salesByDay.length > 0 && (
              <div className="chart-card section">
                <h3>Receita diária</h3>
                <div className="chart-area">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={report.salesByDay}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis
                          dataKey="day"
                          tickFormatter={(value) =>
                            new Date(value + "T00:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })
                          }
                        />
                        <YAxis />
                        <Tooltip
                          formatter={(value: any) => `R$ ${(value / 100).toFixed(2).replace(".", ",")}`}
                          labelFormatter={(label) => new Date(label + "T00:00:00").toLocaleDateString("pt-BR")}
                        />
                        <Legend />
                        <Line
                          type="monotone"
                          dataKey="totalCents"
                          stroke="#db4c1e"
                          name="Receita (R$)"
                          dot={{ fill: "#db4c1e", r: 4 }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

            {report.salesByDay && report.salesByDay.length > 0 && (
              <div className="chart-card section">
                <h3>Pedidos por dia</h3>
                <div className="chart-area">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={report.salesByDay}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis
                          dataKey="day"
                          tickFormatter={(value) =>
                            new Date(value + "T00:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })
                          }
                        />
                        <YAxis />
                        <Tooltip labelFormatter={(label) => new Date(label + "T00:00:00").toLocaleDateString("pt-BR")} />
                        <Legend />
                        <Bar dataKey="orderCount" fill="#1a7f5a" name="Quantidade de pedidos" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

            <div className="card section">
              <h3>Detalhes diários</h3>
              <div style={{ overflowX: "auto" }}>
                <table className="table">
                  <thead>
                      <tr>
                        <th>Data</th>
                        <th style={{ textAlign: "right" }}>Pedidos</th>
                        <th style={{ textAlign: "right" }}>Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.salesByDay.map((day: any) => (
                        <tr key={day.day}>
                          <td>{new Date(day.day + "T00:00:00").toLocaleDateString("pt-BR")}</td>
                          <td style={{ textAlign: "right" }}>{day.orderCount}</td>
                          <td style={{ textAlign: "right" }}>R$ {money(day.totalCents)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {tab === "historico" && <RelatoriosHistoricoTab />}
      {tab === "produtos" && <RelatoriosProdutosTab />}
    </div>
  );
}

function RelatoriosHistoricoTab() {
  const [users, setUsers] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [topItems, setTopItems] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);

  const [startDate, setStartDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().split("T")[0];
  });
  const [endDate, setEndDate] = useState(new Date().toISOString().split("T")[0]);
      const [userId, setUserId] = useState<string>("all");

  function money(cents: number) {
    return (cents / 100).toFixed(2).replace(".", ",");
  }

  async function load(next?: { startDate?: string; endDate?: string; userId?: string }) {
    const params = new URLSearchParams();
    const start = next?.startDate ?? startDate;
    const end = next?.endDate ?? endDate;
    const waiter = next?.userId ?? userId;
    if (start) params.append("startDate", start);
    if (end) params.append("endDate", end);
    if (waiter !== "all") params.append("userId", waiter);

    try {
      const res = await authFetch(`/api/sales/history?${params}`);
      if (!res.ok) {
        throw new Error(await res.text());
      }
      const data = await res.json();
      setOrders(data.orders || []);
      setSummary(data.summary || {});
      setTopItems(data.topItems || []);
    } catch (e) {
      console.error(e);
      setOrders([]);
      setSummary(null);
      setTopItems([]);
    }
  }

  useEffect(() => {
    authFetch("/api/users")
      .then((r) => r.json())
      .then((data) => setUsers(data || []))
      .catch((e) => console.error(e));
  }, []);

  useEffect(() => {
    load();
  }, []);

  function applyPreset(preset: ReportPreset) {
    const range = getPresetRange(preset);
    setStartDate(range.start);
    setEndDate(range.end);
    load({ startDate: range.start, endDate: range.end });
  }

  const colors = ["#db4c1e", "#1a7f5a", "#d08b1a", "#24364b", "#6b5b95", "#3f8efc"];

  return (
    <div>
      <section className={`card section ${styles.reportFilters}`} aria-label="Filtros do histórico">
        <div className={styles.filterFields}>
          <label className="field">
            <span className="label">Data inicial</span>
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="input" />
          </label>
          <label className="field">
            <span className="label">Data final</span>
            <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="input" />
          </label>
          <label className="field">
            <span className="label">Garçom</span>
            <select value={userId} onChange={(e) => setUserId(e.target.value)} className="select">
              <option value="all">Todos</option>
              {users
                .filter((u) => u.role === "GARCOM")
                .map((u) => (
                  <option key={u.id} value={u.id}>{u.name}</option>
                ))}
            </select>
          </label>
        </div>
        <ReportPeriodActions onSelect={applyPreset} />
        <button type="button" onClick={() => load()} className={`btn btn-secondary ${styles.reportSearch}`}>
          Pesquisar
        </button>
      </section>

      {summary && (
        <MetricCards items={[
          { label: "Faturamento", value: formatCurrency(summary.totalRevenue || 0), highlighted: true },
          { label: "Ticket médio", value: formatCurrency(summary.averageTicket || 0) },
          { label: "Total de pedidos", value: summary.totalOrders || 0 },
          { label: "Taxa de serviço", value: formatCurrency(summary.totalService || 0) },
        ]} />
      )}

      <div className="chart-card section">
        <h3>Itens mais vendidos</h3>
        {topItems.length > 0 ? (
          <div className="chart-area">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={topItems}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="name" angle={-45} textAnchor="end" height={80} />
                <YAxis />
                <Tooltip />
                <Bar dataKey="qty" fill="#db4c1e">
                  {topItems.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={colors[index % colors.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="muted">Sem vendas neste período</p>
        )}
      </div>

      {topItems.length > 0 && (
        <div className="card section">
          <h3>Produtos mais vendidos</h3>
          <div className="stack">
            {topItems.slice(0, 5).map((item) => (
              <div key={item.name} className="row-between">
                <strong>{item.name}</strong>
                <span className="muted">{item.qty}x</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="card">
        <h3>Histórico detalhado</h3>
        {orders && orders.length > 0 ? (
          <div style={{ overflowX: "auto" }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Código</th>
                  <th>Data/Hora</th>
                  <th>Garçom</th>
                  <th>Mesa</th>
                  <th>Itens</th>
                  <th style={{ textAlign: "right" }}>Total</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order: any) => (
                  <tr key={order.id}>
                    <td className="muted">{order.code || "-"}</td>
                    <td>{order.closedAt ? new Date(order.closedAt).toLocaleString("pt-BR") : "-"}</td>
                    <td>{order.user?.name || "-"}</td>
                    <td>{order.table?.name || "-"}</td>
                    <td>{order.items?.map((item: any) => `${item.qty}x ${item.product?.name}`).join(", ") || "-"}</td>
                    <td style={{ textAlign: "right" }}>R$ {money(order.totalCents || 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted">Nenhum pedido encontrado neste período</p>
        )}
      </div>
    </div>
  );
}

function RelatoriosProdutosTab() {
  const [startDate, setStartDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().split("T")[0];
  });
  const [endDate, setEndDate] = useState(new Date().toISOString().split("T")[0]);
  const [items, setItems] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load(next?: { startDate?: string; endDate?: string }) {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      const start = next?.startDate ?? startDate;
      const end = next?.endDate ?? endDate;
      if (start) params.append("startDate", start);
      if (end) params.append("endDate", end);

      const res = await authFetch(`/api/sales/history?${params}`);
      if (!res.ok) {
        throw new Error(await res.text());
      }
      const data = await res.json();
      setItems(data.items || []);
      setSummary(data.summary || null);
    } catch (e: any) {
      console.error(e);
      setItems([]);
      setSummary(null);
      setError(e?.message || "Erro ao carregar produtos");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const totalQty = items.reduce((acc: number, item: any) => acc + (item.qty || 0), 0);

  return (
    <div>
      <section className={`card section ${styles.reportFilters}`} aria-label="Filtros de produtos vendidos">
        <div className={styles.filterFields}>
          <label className="field">
            <span className="label">Data inicial</span>
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="input" />
          </label>
          <label className="field">
            <span className="label">Data final</span>
            <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="input" />
          </label>
        </div>
        <button type="button" onClick={() => load()} className={`btn btn-secondary ${styles.reportSearch}`}>
          Pesquisar
        </button>
      </section>

      {loading ? (
        <p className="muted">Carregando...</p>
      ) : error ? (
        <div className="card card-soft">{error}</div>
      ) : (
        <>
          {summary && (
            <MetricCards items={[
              { label: "Quantidade vendida", value: totalQty },
              { label: "Total de pedidos", value: summary.totalOrders },
            ]} />
          )}

          <div className="card">
            <h3>Produtos vendidos</h3>
            {items.length === 0 ? (
              <p className="muted">Sem vendas neste período</p>
            ) : (
              <div style={{ overflowX: "auto" }}>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Código</th>
                      <th>Produto</th>
                      <th style={{ textAlign: "right" }}>Quantidade</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item) => (
                      <tr key={item.code || item.name}>
                        <td className="muted">{item.code || "-"}</td>
                        <td>{item.name}</td>
                        <td style={{ textAlign: "right" }}>{item.qty}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function ClosedOrdersSection() {
  const [orders, setOrders] = useState<any[]>([]);
  const [view, setView] = useState<"grid" | "list">("grid");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch("/api/orders", { cache: "no-store" });
      if (!res.ok) {
        throw new Error(await res.text());
      }
      const data = await res.json();
      const closedOrders = Array.isArray(data) ? data.filter((o: any) => o.status === "CLOSED") : [];
      closedOrders.sort((a: any, b: any) => {
        const aDate = a.closedAt ? new Date(a.closedAt).getTime() : 0;
        const bDate = b.closedAt ? new Date(b.closedAt).getTime() : 0;
        return bDate - aDate;
      });
      setOrders(closedOrders);
    } catch (e: any) {
      setOrders([]);
      setError(e?.message || "Erro ao carregar pedidos");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  function money(cents: number) {
    return (cents / 100).toFixed(2).replace(".", ",");
  }

  function openReceipt(orderId: string) {
    window.open(`/print/order?orderId=${orderId}`, "_blank");
  }

  return (
    <div>
      <h2 className="page-title">Pedidos fechados</h2>
      <p className="page-subtitle">Historico do caixa com acesso aos cupons.</p>

      <div className="row section">
        <button onClick={() => setView("grid")} className={`btn ${view === "grid" ? "btn-primary" : "btn-ghost"}`}>
          Grid
        </button>
        <button onClick={() => setView("list")} className={`btn ${view === "list" ? "btn-primary" : "btn-ghost"}`}>
          Lista
        </button>
        <button onClick={() => load()} className="btn btn-ghost">
          Atualizar
        </button>
      </div>

      {loading ? (
        <p className="muted">Carregando pedidos...</p>
      ) : error ? (
        <div className="card card-soft">{error}</div>
      ) : orders.length === 0 ? (
        <div className="status-note">Sem pedidos fechados!</div>
      ) : view === "grid" ? (
        <div className="grid grid-auto section">
          {orders.map((order) => {
            const canceledItems = (order.items || []).filter((it: any) => it.canceledAt);
            return (
              <div key={order.id} className="card">
              <div className="row-between">
                <div>
                  <h3 style={{ margin: 0 }}>{order.table?.name || "Mesa"}</h3>
                  {order.code ? <div className="muted">Codigo: {order.code}</div> : null}
                </div>
                <span className="badge badge-success">Fechado</span>
              </div>

              <div className="card section">
                <div className="row-between">
                  <span>Total</span>
                  <strong>R$ {money(order.totalCents || 0)}</strong>
                </div>
                <div className="muted" style={{ fontSize: "0.8rem", marginTop: 4 }}>
                  {order.items?.length || 0} item(ns)
                </div>
                {order.closedAt && (
                  <div className="muted" style={{ fontSize: "0.8rem", marginTop: 4 }}>
                    Fechado em {new Date(order.closedAt).toLocaleString("pt-BR")}
                  </div>
                )}
                {canceledItems.length > 0 ? (
                  <div className="card card-soft" style={{ marginTop: 12 }}>
                    <strong>Itens cancelados</strong>
                    <div className="stack" style={{ marginTop: 8 }}>
                      {canceledItems.map((item: any) => (
                        <div key={item.id} className="muted">
                          {item.qty}x {item.product?.name || "Item"}{item.canceledReason ? ` - ${item.canceledReason}` : ""}
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="row">
                <button onClick={() => openReceipt(order.id)} className="btn btn-secondary">
                  Ver cupom
                </button>
                <button onClick={() => openReceipt(order.id)} className="btn btn-ghost">
                  Baixar PDF
                </button>
              </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="stack section">
          {orders.map((order) => {
            const canceledItems = (order.items || []).filter((it: any) => it.canceledAt);
            return (
              <div key={order.id} className="card list-item">
              <div>
                <strong>{order.table?.name || "Mesa"}</strong>
                <div className="muted">
                  {order.code ? `Codigo ${order.code} ` : ""}
                  {order.closedAt ? `- ${new Date(order.closedAt).toLocaleString("pt-BR")}` : ""}
                </div>
                <div className="muted">{order.items?.length || 0} item(ns)</div>
                {canceledItems.length > 0 ? (
                  <div className="muted">Cancelados: {canceledItems.length}</div>
                ) : null}
              </div>
              <div className="row">
                <strong>R$ {money(order.totalCents || 0)}</strong>
                <button onClick={() => openReceipt(order.id)} className="btn btn-secondary">
                  Cupom
                </button>
              </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ProductsSection() {
  const [products, setProducts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    name: "",
    priceCents: 0,
    imageUrl: "",
    categoryId: "",
    stockQty: 0,
    stockMin: 0,
  });
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState("");
  const [categories, setCategories] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const savingProduct = useRef(false);

  const loadProducts = async () => {
    setLoading(true);
    try {
      const res = await authFetch("/api/products");
      if (res.ok) {
        setProducts(await res.json());
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProducts();
  }, []);

  useEffect(() => {
    authFetch("/api/categories")
      .then((r) => r.json())
      .then((data) => setCategories(Array.isArray(data) ? data : []))
      .catch((e) => console.error(e));
  }, []);

  useEffect(() => {
    if (imageFile) {
      const url = URL.createObjectURL(imageFile);
      setImagePreview(url);
      return () => URL.revokeObjectURL(url);
    }
    setImagePreview(formData.imageUrl || "");
  }, [imageFile, formData.imageUrl]);

  async function uploadImage(file: File) {
    const data = new FormData();
    data.append("file", file);
    const res = await authFetch("/api/products/upload", {
      method: "POST",
      body: data,
    });
    if (!res.ok) {
      throw new Error(res.status === 413 ? "Imagem muito grande (máx. 5MB)." : await res.text());
    }
    const payload = await res.json();
    return String(payload.url || "");
  }

  const handleSave = async () => {
    if (savingProduct.current) return;
    if (!formData.name || formData.priceCents <= 0) {
      alert("Preencha todos os campos corretamente");
      return;
    }

    savingProduct.current = true;
    setSaving(true);
    try {
      const method = editingId ? "PATCH" : "POST";
      const url = editingId ? `/api/products/${editingId}` : "/api/products";
      let imageUrl = formData.imageUrl.trim();

      if (imageFile) {
        imageUrl = await uploadImage(imageFile);
      }

      const res = await authFetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...formData, imageUrl, categoryId: formData.categoryId || null }),
      });

      if (!res.ok) {
        alert(await res.text());
        return;
      }
      setShowForm(false);
      setEditingId(null);
      setFormData({
        name: "",
        priceCents: 0,
        imageUrl: "",
        categoryId: "",
        stockQty: 0,
        stockMin: 0,
      });
      setImageFile(null);
      await loadProducts();
    } catch (e) {
      console.error(e);
      alert(e instanceof Error && e.message ? e.message : "Erro ao salvar produto");
    } finally {
      savingProduct.current = false;
      setSaving(false);
    }
  };

  const handleDelete = async ({ id, name, code }: { id: string; name: string; code?: string | null }) => {
    const label = code ? `${name} (código ${code})` : name;
    if (!confirm(`Remover ${label} do cardápio?`)) return;

    try {
      const res = await authFetch(`/api/products/${id}`, { method: "DELETE" });
      if (res.ok) {
        setProducts((current) => current.filter((product) => product.id !== id));
      } else {
        const body = await res.json().catch(() => null);
        alert(body?.error || (res.status === 401 ? "Entre novamente para excluir produtos." : "Erro ao excluir produto"));
      }
    } catch (e) {
      console.error(e);
      alert("Erro ao excluir produto");
    }
  };

  return (
    <div>
      <div className="row-between section">
        <div>
          <h2 className="page-title">Produtos</h2>
          <p className="page-subtitle">Cadastre e atualize o cardápio.</p>
        </div>
        <button
          onClick={() => {
            setShowForm(!showForm);
            setEditingId(null);
            setFormData({ name: "", priceCents: 0, imageUrl: "", categoryId: "", stockQty: 0, stockMin: 0 });
            setImageFile(null);
          }}
          className="btn btn-success"
        >
          Novo produto
        </button>
      </div>

      {showForm && (
        <div className="card section stack">
          <div className="field">
            <label className="label">Nome do produto</label>
            <input
              type="text"
              placeholder="Ex: X-burger"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="input"
            />
          </div>
          <div className="field">
            <label className="label">Categoria</label>
            <select
              value={formData.categoryId}
              onChange={(e) => setFormData({ ...formData, categoryId: e.target.value })}
              className="select"
            >
              <option value="">Sem categoria</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="label">Imagem (URL)</label>
            <input
              type="text"
              placeholder="https://..."
              value={formData.imageUrl}
              onChange={(e) => setFormData({ ...formData, imageUrl: e.target.value })}
              className="input"
            />
          </div>
          <div className="field">
            <label className="label">Upload de imagem</label>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              onChange={(e) => setImageFile(e.target.files?.[0] || null)}
              className="input"
            />
          </div>
          {imagePreview ? (
            <div className="row">
              <img src={imagePreview} alt="Preview" className="image-preview" />
            </div>
          ) : null}
          <div className="field">
            <label className="label">Preço (centavos)</label>
            <input
              type="number"
              placeholder="Ex: 1290"
              value={formData.priceCents}
              onChange={(e) => setFormData({ ...formData, priceCents: parseInt(e.target.value) || 0 })}
              className="input"
            />
          </div>
          <div className="grid grid-tight">
            <div className="field">
              <label className="label">Estoque</label>
              <input
                type="number"
                value={formData.stockQty}
                onChange={(e) => setFormData({ ...formData, stockQty: parseInt(e.target.value) || 0 })}
                className="input"
              />
            </div>
            <div className="field">
              <label className="label">Estoque mínimo</label>
              <input
                type="number"
                value={formData.stockMin}
                onChange={(e) => setFormData({ ...formData, stockMin: parseInt(e.target.value) || 0 })}
                className="input"
              />
            </div>
          </div>
          <div className="row">
            <button onClick={handleSave} className="btn btn-primary" disabled={saving}>
              {saving ? "Salvando..." : "Salvar"}
            </button>
            <button onClick={() => setShowForm(false)} className="btn btn-ghost">
              Cancelar
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <p className="muted">Carregando...</p>
      ) : (
        <div className="stack">
          {products.map((p) =>
            editingId === p.id ? (
              <div key={p.id} className="card stack">
                <div className="field">
                  <label className="label">Nome do produto</label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="input"
                  />
                </div>
                <div className="field">
                  <label className="label">Categoria</label>
                  <select
                    value={formData.categoryId}
                    onChange={(e) => setFormData({ ...formData, categoryId: e.target.value })}
                    className="select"
                  >
                    <option value="">Sem categoria</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label className="label">Imagem (URL)</label>
                  <input
                    type="text"
                    value={formData.imageUrl}
                    onChange={(e) => setFormData({ ...formData, imageUrl: e.target.value })}
                    className="input"
                  />
                </div>
                <div className="field">
                  <label className="label">Upload de imagem</label>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={(e) => setImageFile(e.target.files?.[0] || null)}
                    className="input"
                  />
                </div>
                {imagePreview ? (
                  <div className="row">
                    <img src={imagePreview} alt="Preview" className="image-preview" />
                  </div>
                ) : null}
                <div className="field">
                  <label className="label">Preço (centavos)</label>
                  <input
                    type="number"
                    value={formData.priceCents}
                    onChange={(e) => setFormData({ ...formData, priceCents: parseInt(e.target.value) || 0 })}
                    className="input"
                  />
                </div>
                <div className="grid grid-tight">
                  <div className="field">
                    <label className="label">Estoque</label>
                    <input
                      type="number"
                      value={formData.stockQty}
                      onChange={(e) => setFormData({ ...formData, stockQty: parseInt(e.target.value) || 0 })}
                      className="input"
                    />
                  </div>
                  <div className="field">
                    <label className="label">Estoque mínimo</label>
                    <input
                      type="number"
                      value={formData.stockMin}
                      onChange={(e) => setFormData({ ...formData, stockMin: parseInt(e.target.value) || 0 })}
                      className="input"
                    />
                  </div>
                </div>
                <div className="row">
                  <button onClick={handleSave} className="btn btn-primary" disabled={saving}>
                    {saving ? "Salvando..." : "Salvar"}
                  </button>
                  <button
                    onClick={() => {
                      setEditingId(null);
        setFormData({ name: "", priceCents: 0, imageUrl: "", categoryId: "", stockQty: 0, stockMin: 0 });
                      setImageFile(null);
                      setShowForm(false);
                    }}
                    className="btn btn-ghost"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              <div key={p.id} className="card list-item">
                <div className="row" style={{ flex: 1 }}>
                  {p.imageUrl ? (
                    <img src={p.imageUrl} alt={p.name} className="product-thumb" />
                  ) : (
                    <div className="product-thumb" />
                  )}
                  <div>
                    <strong>{p.name}</strong>
                    {p.code ? <div className="muted">Código: {p.code}</div> : null}
                    {p.category?.name ? <div className="muted">Categoria: {p.category.name}</div> : null}
                    <div className="muted">R$ {(p.priceCents / 100).toFixed(2).replace(".", ",")}</div>
                    <div className="muted">Estoque: {p.stockQty ?? 0} (mín: {p.stockMin ?? 0})</div>
                  </div>
                </div>
                <div className="row">
                  <button
                  onClick={() => {
                    setEditingId(p.id);
                    setFormData({
                      name: p.name,
                      priceCents: p.priceCents,
                      imageUrl: p.imageUrl || "",
                      categoryId: p.categoryId || "",
                      stockQty: p.stockQty || 0,
                      stockMin: p.stockMin || 0,
                    });
                    setImageFile(null);
                    setShowForm(false);
                  }}
                    className="btn btn-warning"
                  >
                    Editar
                  </button>
                  <button onClick={() => handleDelete(p)} className="btn btn-danger">
                    Excluir
                  </button>
                </div>
              </div>
            )
          )}
        </div>
      )}
    </div>
  );
}

function CategoriesSection() {
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({ name: "" });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");

  const loadCategories = async () => {
    setLoading(true);
    try {
      const res = await authFetch("/api/categories");
      if (res.ok) {
        const data = await res.json();
        const sorted = Array.isArray(data)
          ? [...data].sort((a, b) =>
              String(a.name).localeCompare(String(b.name), "pt-BR", { numeric: true, sensitivity: "base" })
            )
          : data;
        setCategories(sorted);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCategories();
  }, []);

  const handleSave = async () => {
    if (!formData.name.trim()) {
      alert("Nome e obrigatorio");
      return;
    }

    try {
      const res = await authFetch("/api/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: formData.name.trim() }),
      });

      if (res.ok) {
        setShowForm(false);
        setFormData({ name: "" });
        await loadCategories();
      }
    } catch (e) {
      console.error(e);
      alert("Erro ao salvar categoria");
    }
  };

  return (
    <div>
      <div className="row-between section">
        <div>
          <h2 className="page-title">Categorias</h2>
          <p className="page-subtitle">Organize os produtos por tipo.</p>
        </div>
        <button
          onClick={() => {
            setShowForm(!showForm);
            setFormData({ name: "" });
          }}
          className="btn btn-success"
        >
          Nova categoria
        </button>
      </div>

      {showForm && (
        <div className="card section stack">
          <div className="field">
            <label className="label">Nome da categoria</label>
            <input
              type="text"
              placeholder="Ex: Bebidas"
              value={formData.name}
              onChange={(e) => setFormData({ name: e.target.value })}
              className="input"
            />
          </div>
          <div className="row">
            <button onClick={handleSave} className="btn btn-primary">
              Salvar
            </button>
            <button onClick={() => setShowForm(false)} className="btn btn-ghost">
              Cancelar
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <p className="muted">Carregando...</p>
      ) : (
        <div className="grid grid-five">
          {categories.map((c) => (
            <div key={c.id} className="card table-card stack">
              {editingId === c.id ? (
                <>
                  <input value={editingName} onChange={(e) => setEditingName(e.target.value)} className="input" />
                  <div className="row">
                    <button
                      onClick={async () => {
                        const name = editingName.trim();
                        if (!name) return;
                        try {
                          const res = await authFetch(`/api/categories/${c.id}`, {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ name }),
                          });
                          if (res.ok) {
                            setEditingId(null);
                            setEditingName("");
                            await loadCategories();
                          }
                        } catch (e) {
                          console.error(e);
                        }
                      }}
                      className="btn btn-primary"
                    >
                      Salvar
                    </button>
                    <button
                      onClick={() => {
                        setEditingId(null);
                        setEditingName("");
                      }}
                      className="btn btn-ghost"
                    >
                      Cancelar
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <strong>{c.name}</strong>
                  <div className="row">
                    <button
                      onClick={() => {
                        setEditingId(c.id);
                        setEditingName(c.name);
                      }}
                      className="btn btn-warning"
                    >
                      Editar
                    </button>
                    <button
                      onClick={async () => {
                        if (!confirm("Tem certeza?")) return;
                        try {
                          const res = await authFetch(`/api/categories/${c.id}`, { method: "DELETE" });
                          if (res.ok) {
                            await loadCategories();
                          }
                        } catch (e) {
                          console.error(e);
                        }
                      }}
                      className="btn btn-danger"
                    >
                      Deletar
                    </button>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function CompanySettingsSection() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState({
    name: "",
    phone: "",
    email: "",
    address: "",
    logoUrl: "",
  });

  const loadCompany = async () => {
    setLoading(true);
    try {
      const res = await authFetch("/api/company");
      if (res.ok) {
        const data = await res.json();
        setFormData({
          name: data?.name || "",
          phone: data?.phone || "",
          email: data?.email || "",
          address: data?.address || "",
          logoUrl: data?.logoUrl || "",
        });
      }
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCompany();
  }, []);

  const handleUpload = async (file: File | null) => {
    if (!file) return;
    const form = new FormData();
    form.append("file", file);
    try {
      const res = await authFetch("/api/products/upload", {
        method: "POST",
        body: form,
      });
      if (!res.ok) {
        alert(res.status === 413 ? "Imagem muito grande (máx. 5MB)." : await res.text());
        return;
      }
      const data = await res.json();
      setFormData((prev) => ({ ...prev, logoUrl: data.url }));
    } catch (error) {
      console.error(error);
      alert("Erro ao enviar imagem");
    }
  };

  const handleSave = async () => {
    if (!formData.name.trim()) {
      alert("Nome da empresa é obrigatório");
      return;
    }
    setSaving(true);
    try {
      const res = await authFetch("/api/company", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formData.name.trim(),
          phone: formData.phone.trim(),
          email: formData.email.trim(),
          address: formData.address.trim(),
          logoUrl: formData.logoUrl.trim(),
        }),
      });
      if (!res.ok) {
        alert(await res.text());
        return;
      }
      await loadCompany();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("company-updated"));
      }
    } catch (error) {
      console.error(error);
      alert("Erro ao salvar");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="row-between section">
        <div>
          <h2 className="page-title">Configuração da empresa</h2>
          <p className="page-subtitle">Atualize as informações e a identidade visual.</p>
        </div>
      </div>

      {loading ? (
        <p className="muted">Carregando...</p>
      ) : (
        <div className="card section stack">
          <div className="field">
            <label className="label">Nome da empresa</label>
            <input
              type="text"
              className="input"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            />
          </div>
          <div className="grid grid-tight">
            <div className="field">
              <label className="label">Telefone</label>
              <input
                type="text"
                className="input"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
              />
            </div>
            <div className="field">
              <label className="label">Email</label>
              <input
                type="email"
                className="input"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
              />
            </div>
          </div>
          <div className="field">
            <label className="label">Endereço</label>
            <input
              type="text"
              className="input"
              value={formData.address}
              onChange={(e) => setFormData({ ...formData, address: e.target.value })}
            />
          </div>
          <div className="field">
            <label className="label">Logo</label>
            <div className="row">
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={(e) => handleUpload(e.target.files?.[0] || null)}
              />
              {formData.logoUrl ? (
                <button
                  type="button"
                  onClick={() => setFormData({ ...formData, logoUrl: "" })}
                  className="btn btn-ghost"
                >
                  Remover logo
                </button>
              ) : null}
            </div>
            {formData.logoUrl ? (
              <div style={{ marginTop: 12 }}>
                <img src={formData.logoUrl} alt="Logo da empresa" style={{ maxHeight: 80 }} />
              </div>
            ) : null}
          </div>
          <div className="row">
            <button onClick={handleSave} className="btn btn-primary" disabled={saving}>
              {saving ? "Salvando..." : "Salvar"}
            </button>
            <button onClick={loadCompany} className="btn btn-ghost">
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function TablesSection() {
  const [tables, setTables] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({ name: "" });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");

  const loadTables = async () => {
    setLoading(true);
    try {
      const res = await authFetch("/api/tables");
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
  };

  useEffect(() => {
    loadTables();
  }, []);

  const handleSave = async () => {
    if (!formData.name) {
      alert("Nome e obrigatorio");
      return;
    }

    try {
      const res = await authFetch("/api/tables", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });

      if (res.ok) {
        setShowForm(false);
        setFormData({ name: "" });
        await loadTables();
      }
    } catch (e) {
      console.error(e);
      alert("Erro ao salvar mesa");
    }
  };

  return (
    <div>
      <div className="row-between section">
        <div>
          <h2 className="page-title">Mesas</h2>
          <p className="page-subtitle">Gerencie as mesas ativas.</p>
        </div>
        <div className="row">
          <Link href="/garcom" className="btn btn-secondary">Acessar comandas</Link>
          <button
            onClick={() => {
              setShowForm(!showForm);
              setFormData({ name: "" });
            }}
            className="btn btn-success"
          >
            Nova mesa
          </button>
        </div>
      </div>

      {showForm && (
        <div className="card section stack">
          <div className="field">
            <label className="label">Nome da mesa</label>
            <input
              type="text"
              placeholder="Ex: Mesa 12"
              value={formData.name}
              onChange={(e) => setFormData({ name: e.target.value })}
              className="input"
            />
          </div>
          <div className="row">
            <button onClick={handleSave} className="btn btn-primary">
              Salvar
            </button>
            <button onClick={() => setShowForm(false)} className="btn btn-ghost">
              Cancelar
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <p className="muted">Carregando...</p>
      ) : (
        <div className="grid grid-five">
          {tables.map((t) => (
            <div key={t.id} className="card table-card stack">
              {editingId === t.id ? (
                <>
                  <input
                    value={editingName}
                    onChange={(e) => setEditingName(e.target.value)}
                    className="input"
                  />
                  <div className="row">
                    <button
                      onClick={async () => {
                        const name = editingName.trim();
                        if (!name) return;
                        try {
                          const res = await authFetch(`/api/tables/${t.id}`, {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ name }),
                          });
                          if (res.ok) {
                            setEditingId(null);
                            setEditingName("");
                            await loadTables();
                          }
                        } catch (e) {
                          console.error(e);
                        }
                      }}
                      className="btn btn-primary"
                    >
                      Salvar
                    </button>
                    <button
                      onClick={() => {
                        setEditingId(null);
                        setEditingName("");
                      }}
                      className="btn btn-ghost"
                    >
                      Cancelar
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <strong>{t.name}</strong>
                  <div className="row">
                    <button
                      onClick={() => {
                        setEditingId(t.id);
                        setEditingName(t.name);
                      }}
                      className="btn btn-warning"
                    >
                      Editar
                    </button>
                    <button
                      onClick={async () => {
                        if (!confirm("Tem certeza?")) return;
                        try {
                          const res = await authFetch(`/api/tables/${t.id}`, { method: "DELETE" });
                          if (res.ok) {
                            await loadTables();
                          }
                        } catch (e) {
                          console.error(e);
                        }
                      }}
                      className="btn btn-danger"
                    >
                      Deletar
                    </button>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function UsersSection() {
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({ name: "", username: "", pin: "", role: "GARCOM" });

  const loadUsers = async () => {
    setLoading(true);
    try {
      const res = await authFetch("/api/users");
      if (res.ok) {
        setUsers(await res.json());
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsers();
  }, []);

  const handleSave = async () => {
    if (!formData.name || !formData.pin || !formData.username) {
      alert("Preencha todos os campos");
      return;
    }

    try {
      const res = await authFetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });

      if (!res.ok) {
        alert(await res.text());
        return;
      }

      setShowForm(false);
      setFormData({ name: "", username: "", pin: "", role: "GARCOM" });
      await loadUsers();
    } catch (e) {
      console.error(e);
      alert("Erro ao salvar usuario");
    }
  };

  const roleLabels = { ADMIN: "Admin", GARCOM: "Garçom", COZINHA: "Cozinha", CAIXA: "Caixa" };

  return (
    <div>
      <div className="row-between section">
        <div>
        <h2 className="page-title">Usuários</h2>
        <p className="page-subtitle">Controle de acesso por função.</p>
        </div>
        <button
          onClick={() => {
            setShowForm(!showForm);
            setFormData({ name: "", username: "", pin: "", role: "GARCOM" });
          }}
          className="btn btn-success"
        >
          Novo usuário
        </button>
      </div>

      {showForm && (
        <div className="card section stack">
          <div className="field">
            <label className="label">Nome</label>
            <input
              type="text"
              placeholder="Nome"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="input"
            />
          </div>
          <div className="field">
            <label className="label">Usuário</label>
            <input
              type="text"
              placeholder="Ex: joao"
              value={formData.username}
              onChange={(e) => setFormData({ ...formData, username: e.target.value })}
              className="input"
            />
          </div>
          <div className="field">
            <label className="label">PIN (4 dígitos)</label>
            <input
              type="text"
              placeholder="PIN"
              value={formData.pin}
              onChange={(e) => setFormData({ ...formData, pin: e.target.value })}
              className="input"
            />
          </div>
          <div className="field">
            <label className="label">Perfil</label>
            <select
              value={formData.role}
              onChange={(e) => setFormData({ ...formData, role: e.target.value })}
              className="select"
            >
              <option value="GARCOM">Garçom</option>
              <option value="COZINHA">Cozinha</option>
              <option value="CAIXA">Caixa</option>
              <option value="ADMIN">Admin</option>
            </select>
          </div>
          <div className="row">
            <button onClick={handleSave} className="btn btn-primary">
              Salvar
            </button>
            <button onClick={() => setShowForm(false)} className="btn btn-ghost">
              Cancelar
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <p className="muted">Carregando...</p>
      ) : (
        <div className="stack">
          {users.map((u) => (
            <div key={u.id} className="card list-item">
              <div>
                <strong>{u.name}</strong>
                <div className="muted">
                  PIN: {u.pin} - {roleLabels[u.role as keyof typeof roleLabels]}
                </div>
              </div>
              <button
                onClick={async () => {
                  if (!confirm("Tem certeza?")) return;
                  try {
                    const res = await authFetch(`/api/users/${u.id}`, { method: "DELETE" });
                    if (res.ok) {
                      await loadUsers();
                    }
                  } catch (e) {
                    console.error(e);
                  }
                }}
                className="btn btn-danger"
              >
                Deletar
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function AdminPage() {
  return (
    <ProtectedRoute requiredRoles={["ADMIN"]}>
      <AdminDashboardContent />
    </ProtectedRoute>
  );
}










