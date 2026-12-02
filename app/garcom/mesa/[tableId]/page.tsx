"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Navbar } from "@/app/navbar";
import { ProtectedRoute } from "@/app/protected-route";
import { useAuth } from "@/app/auth-context";

type Product = {
  id: string;
  name: string;
  priceCents: number;
  imageUrl?: string | null;
  categoryId?: string | null;
  category?: { id: string; name: string } | null;
};
type OrderItem = {
  id: string;
  qty: number;
  note?: string | null;
  product: Product;
  sentToKitchenAt?: string | null;
  preparedAt?: string | null;
  canceledAt?: string | null;
  canceledReason?: string | null;
  canceledBy?: string | null;
};
type Order = {
  id: string;
  status: string;
  serviceEnabled: boolean;
  serviceRateBps: number;
  items: OrderItem[];
  table?: { name: string };
  code?: string | null;
  paymentMethod?: string | null;
  totalCents?: number | null;
};

const paymentLabels: Record<string, string> = {
  DINHEIRO: "Dinheiro",
  CARTAO: "Cartão",
  PIX: "Pix",
};

function MesaPageContent({ params }: { params: Promise<{ tableId: string }> | { tableId: string } }) {
  const { user, getCompanyHeaders } = useAuth();
  const searchParams = useSearchParams();
  const userId = searchParams.get("userId") || user?.id;

  const [order, setOrder] = useState<Order | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [productId, setProductId] = useState("");
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [categoryId, setCategoryId] = useState("all");
  const [qty, setQty] = useState("1");
  const [note, setNote] = useState("");
  const [tableId, setTableId] = useState<string | null>(null);
  const [loadingOrder, setLoadingOrder] = useState(true);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [cancelItemId, setCancelItemId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [canceling, setCanceling] = useState(false);
  const [addingItem, setAddingItem] = useState(false);
  const [sendingToKitchen, setSendingToKitchen] = useState(false);
  const [savingService, setSavingService] = useState(false);
  const [requestingCheckout, setRequestingCheckout] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState("");
  const [closingOrder, setClosingOrder] = useState(false);
  const [closeError, setCloseError] = useState<string | null>(null);
  const busy = addingItem || canceling || sendingToKitchen || savingService || requestingCheckout || closingOrder;

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(id);
  }, [toast]);

  function money(cents: number) {
    return (cents / 100).toFixed(2).replace(".", ",");
  }

  async function loadOrder(tid: string, silent = false) {
    if (!silent) {
      setLoadingOrder(true);
    }
    setError(null);
    try {
      if (!tid) throw new Error("tableId não foi fornecido");
      const res = await fetch("/api/orders/open", {
        method: "POST",
        headers: getCompanyHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ tableId: tid, userId: userId || undefined }),
      });
      if (!res.ok) throw new Error(await res.text());
      const data: Order = await res.json();
      setOrder(data);
      setPaymentMethod((current) => current || data.paymentMethod || "");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao carregar a comanda");
    } finally {
      if (!silent) {
        setLoadingOrder(false);
      }
    }
  }

  async function loadProducts(selectedCategoryId?: string) {
    setLoadingProducts(true);
    try {
      const filter = selectedCategoryId ?? categoryId;
      const params = new URLSearchParams();
      params.set("available", "1");
      if (filter && filter !== "all") {
        params.set("categoryId", filter);
      }
      const res = await fetch(`/api/products?${params.toString()}`, { cache: "no-store", headers: getCompanyHeaders() });
      if (!res.ok) throw new Error("Erro ao carregar produtos");
      const data = await res.json();
      setProducts(data);
      if (data.length && (!productId || !data.some((p: Product) => p.id === productId))) {
        setProductId(data[0].id);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao carregar produtos");
    } finally {
      setLoadingProducts(false);
    }
  }

  useEffect(() => {
    const resolveParams = async () => {
      const resolvedParams = await Promise.resolve(params);
      const tid = resolvedParams.tableId;
      if (!tid) {
        setError("tableId não foi fornecido");
        setLoadingOrder(false);
        setLoadingProducts(false);
        return;
      }
      setTableId(tid);
      loadProducts();
      loadOrder(tid);
    };
    resolveParams();
  }, [params]);

  useEffect(() => {
    fetch("/api/categories", { headers: getCompanyHeaders() })
      .then((r) => r.json())
      .then((data) => setCategories(Array.isArray(data) ? data : []))
      .catch((e) => console.error(e));
  }, [getCompanyHeaders]);

  useEffect(() => {
    const orderId = order?.id;
    if (!orderId || busy || order.status === "CLOSED" || order.status === "CANCELED") return;
    let canceled = false;
    async function refreshOrder() {
      try {
        const response = await fetch(`/api/orders/${orderId}`, {
          cache: "no-store",
          headers: getCompanyHeaders(),
        });
        if (response.ok && !canceled) {
          const updated: Order = await response.json();
          if (!canceled) setOrder(updated);
        }
      } catch (error) {
        console.error("Erro ao atualizar a comanda", error);
      }
    }
    const interval = setInterval(refreshOrder, 4000);
    return () => {
      canceled = true;
      clearInterval(interval);
    };
  }, [order?.id, order?.status, busy, getCompanyHeaders]);

  const subtotalCents = useMemo(() => {
    if (!order) return 0;
    return order.items
      .filter((it) => !it.canceledAt)
      .reduce((acc, it) => acc + it.qty * it.product.priceCents, 0);
  }, [order]);

  const serviceCents = useMemo(() => {
    if (!order) return 0;
    if (!order.serviceEnabled) return 0;
    return Math.round(subtotalCents * (order.serviceRateBps / 10000));
  }, [order, subtotalCents]);

  const totalCents = subtotalCents + serviceCents;
  const hasPendingKitchen = useMemo(() => {
    if (!order) return false;
    return order.items.some((it) => it.sentToKitchenAt && !it.preparedAt && !it.canceledAt);
  }, [order]);
  const hasActiveItems = Boolean(order?.items.some((item) => !item.canceledAt));
  const canEdit = Boolean(order && ["OPEN", "SENT_TO_KITCHEN", "READY"].includes(order.status));
  const canClose = Boolean(order && ["OPEN", "SENT_TO_KITCHEN", "READY", "WAITING_PAYMENT"].includes(order.status));

  async function addItem(e: React.FormEvent) {
    e.preventDefault();
    if (!order || busy || !canEdit) return;
    const q = Number(qty);
    if (!productId || !Number.isInteger(q) || q <= 0) {
      setToast("Escolha um produto e uma quantidade válida");
      return;
    }
    try {
      setAddingItem(true);
      const res = await fetch(`/api/orders/${order.id}/items`, {
        method: "POST",
        headers: getCompanyHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ productId, qty: q, note: note.trim() || null }),
      });
      if (!res.ok) throw new Error(await res.text());
      setQty("1");
      setNote("");
      if (tableId) await loadOrder(tableId, true);
      const productName = products.find((p) => p.id === productId)?.name;
      setToast(productName ? `${productName} adicionado!` : "Item adicionado!");
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Erro ao adicionar item");
    } finally {
      setAddingItem(false);
    }
  }

  function openCancelModal(itemId: string) {
    setCancelItemId(itemId);
    setCancelReason("");
    setCancelError(null);
  }

  function closeCancelModal() {
    setCancelItemId(null);
    setCancelReason("");
    setCancelError(null);
    setCanceling(false);
  }

  async function cancelItem(itemId: string, reason: string) {
    if (!order) return;
    try {
      setCanceling(true);
      const res = await fetch(`/api/orders/${order.id}/items`, {
        method: "DELETE",
        headers: getCompanyHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ itemId, reason: reason || null, canceledBy: userId || null }),
      });
      if (!res.ok) throw new Error(await res.text());
      if (tableId) await loadOrder(tableId, true);
      closeCancelModal();
    } catch (e) {
      setCancelError(e instanceof Error ? e.message : "Erro ao cancelar item");
      setCanceling(false);
    }
  }

  async function toggleService() {
    if (!order || busy) return;
    const nextEnabled = !order.serviceEnabled;
    const prevOrder = order;
    setSavingService(true);
    setOrder({ ...order, serviceEnabled: nextEnabled });
    try {
      const res = await fetch(`/api/orders/${order.id}/service`, {
        method: "PATCH",
        headers: getCompanyHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ enabled: nextEnabled }),
      });
      if (!res.ok) throw new Error(await res.text());
    } catch (e) {
      setOrder(prevOrder);
      setToast(e instanceof Error ? e.message : "Erro ao atualizar a taxa de serviço");
    } finally {
      setSavingService(false);
    }
  }

  async function sendToKitchen() {
    if (busy || !canEdit) return;
    if (!order || !hasActiveItems) {
      setToast("Adicione itens antes de enviar!");
      return;
    }
    try {
      setSendingToKitchen(true);
      const res = await fetch(`/api/orders/${order.id}/kitchen`, { method: "POST", headers: getCompanyHeaders() });
      if (!res.ok) throw new Error(await res.text());
      if (tableId) await loadOrder(tableId, true);
      setToast("Pedido enviado para a cozinha!");
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Erro ao enviar para a cozinha");
    } finally {
      setSendingToKitchen(false);
    }
  }

  async function finishOrder() {
    if (!order || busy || !canClose || !hasActiveItems || !paymentMethod || hasPendingKitchen) return;
    setClosingOrder(true);
    setCloseError(null);
    try {
      const res = await fetch(`/api/orders/${order.id}/close`, {
        method: "POST",
        headers: getCompanyHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ paymentMethod }),
      });
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();
      setOrder(data.closed);
    } catch (error) {
      setCloseError(error instanceof Error ? error.message : "Erro ao fechar a comanda");
    } finally {
      setClosingOrder(false);
    }
  }

  async function requestCheckout() {
    if (!order || busy || !canEdit || !hasActiveItems || hasPendingKitchen) return;
    setRequestingCheckout(true);
    setCloseError(null);
    try {
      const response = await fetch(`/api/orders/${order.id}/checkout`, {
        method: "POST",
        headers: getCompanyHeaders(),
      });
      if (!response.ok) throw new Error(await response.text());
      window.location.href = "/garcom";
    } catch (error) {
      setCloseError(error instanceof Error ? error.message : "Erro ao enviar a comanda para o caixa");
    } finally {
      setRequestingCheckout(false);
    }
  }

  if (loadingOrder || loadingProducts) {
    return (
      <main className="page page-narrow">
        <h1 className="page-title">Mesa</h1>
        <p className="page-subtitle">Carregando dados da comanda.</p>
      </main>
    );
  }

  if (error) {
    return (
      <main className="page page-narrow">
        <h1 className="page-title">Mesa</h1>
        <div className="card card-soft">
          <strong>Erro</strong>
          <div>{error}</div>
          <button onClick={() => tableId && (loadProducts(), loadOrder(tableId))} className="btn btn-ghost">
            Tentar novamente
          </button>
        </div>
      </main>
    );
  }

  if (!order) return <div className="page page-narrow">Carregando pedido...</div>;

  const headerName = order.table?.name || tableId || "";
  const displayTitle = headerName.toLowerCase().startsWith("mesa") ? headerName : `Mesa ${headerName}`;

  if (order.status === "CLOSED") {
    return (
      <>
        <Navbar />
        <main className="page page-narrow">
          <h1 className="page-title">Comanda fechada</h1>
          <p className="page-subtitle">{headerName} · Comanda {order.code}</p>
          <div className="card card-strong stack" role="status">
            <div className="row-between">
              <span>Total pago</span>
              <strong>R$ {money(order.totalCents ?? totalCents)}</strong>
            </div>
            <div className="row-between">
              <span>Forma de pagamento</span>
              <strong>{paymentLabels[order.paymentMethod || ""] || order.paymentMethod}</strong>
            </div>
          </div>
          <div className="row section">
            <a href="/garcom" className="btn btn-success">Voltar para mesas</a>
            <a href={`/print/order?orderId=${order.id}`} target="_blank" rel="noopener noreferrer" className="btn btn-ghost">
              Ver cupom
            </a>
          </div>
        </main>
      </>
    );
  }

  return (
    <>
      <Navbar />
      {toast && <div className="toast toast-center">{toast}</div>}
      {cancelItemId && (
        <div className="modal-backdrop" onClick={closeCancelModal}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Cancelar item</h3>
            <p className="muted" style={{ marginTop: 0 }}>
              Informe o motivo do cancelamento.
            </p>
            <div className="stack">
              <div className="row">
                {["Lançado errado", "Cliente desistiu", "Cozinha demorou", "Pedido duplicado"].map((reason) => (
                  <button
                    key={reason}
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => setCancelReason(reason)}
                  >
                    {reason}
                  </button>
                ))}
              </div>
              <textarea
                className="textarea"
                rows={3}
                placeholder="Detalhe o motivo"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
              />
              {cancelError ? <div className="card card-soft">{cancelError}</div> : null}
              <div className="row">
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={canceling || !cancelReason.trim()}
                  onClick={() => cancelItem(cancelItemId, cancelReason.trim())}
                >
                  {canceling ? "Cancelando..." : "Confirmar cancelamento"}
                </button>
                <button type="button" className="btn btn-ghost" onClick={closeCancelModal}>
                  Voltar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      <main className="page page-narrow">
        <a href="/garcom" className="back-link">&lt;- Voltar para mesas</a>
        <h1 className="page-title">{displayTitle}</h1>
        {order?.code ? <div className="muted">Código do pedido: {order.code}</div> : null}
        <p className="page-subtitle">Feche a comanda por aqui ou envie para o caixa.</p>

        {canEdit && (
          <form onSubmit={addItem} className="card stack">
            <div className="field">
              <label className="label" htmlFor="item-category">Categoria</label>
              <select
                id="item-category"
                value={categoryId}
                disabled={busy}
                onChange={(e) => {
                  const next = e.target.value;
                  setCategoryId(next);
                  loadProducts(next);
                }}
                className="select"
              >
                <option value="all">Todas</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label className="label" htmlFor="item-product">Produto</label>
              <select id="item-product" value={productId} onChange={(e) => setProductId(e.target.value)} className="select" disabled={busy}>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} - R$ {money(p.priceCents)}
                  </option>
                ))}
              </select>
            </div>
            <div className="row">
              <div className="field" style={{ flex: 1 }}>
                <label className="label" htmlFor="item-qty">Quantidade</label>
                <input id="item-qty" type="number" min="1" step="1" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} className="input" disabled={busy} />
              </div>
              <div className="field" style={{ flex: 2 }}>
                <label className="label" htmlFor="item-note">Observação</label>
                <input id="item-note" value={note} onChange={(e) => setNote(e.target.value)} className="input" disabled={busy} />
              </div>
            </div>
            <button className="btn btn-success" disabled={busy || !products.length}>
              {addingItem ? "Adicionando..." : "Adicionar item"}
            </button>
          </form>
        )}

        <div className="card section">
          <label className="row">
            <input type="checkbox" checked={order.serviceEnabled} onChange={toggleService} disabled={busy || !canClose} />
            <span>Incluir taxa de serviço (10%)</span>
          </label>
        </div>

        <div className="section">
          <h2 className="page-title" style={{ fontSize: "1.2rem" }}>
            Itens da comanda
          </h2>
          {order.items.length === 0 ? (
            <p className="muted">Nenhum item adicionado.</p>
          ) : (
            <div className="stack">
              {order.items.map((it) => {
                const isCanceled = Boolean(it.canceledAt);
                const canCancel = canEdit && !isCanceled && !it.preparedAt;
                return (
                  <div key={it.id} className="card list-item">
                    <div>
                      <div style={{ textDecoration: isCanceled ? "line-through" : "none", opacity: isCanceled ? 0.6 : 1 }}>
                        <strong>
                          {it.qty}x {it.product.name}
                        </strong>
                      </div>
                      {it.note && <div className="muted">Obs: {it.note}</div>}
                      {isCanceled ? (
                        <div className="badge badge-neutral" style={{ marginTop: 6 }}>
                          Cancelado
                        </div>
                      ) : null}
                      {isCanceled && it.canceledReason && it.canceledBy !== "COZINHA" ? (
                        <div className="muted">Motivo: {it.canceledReason}</div>
                      ) : null}
                      <div className="muted">R$ {money(it.qty * it.product.priceCents)}</div>
                    </div>
                    {canCancel ? (
                      <button onClick={() => openCancelModal(it.id)} className="btn btn-danger" disabled={busy}>
                        Cancelar
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="card card-strong section">
          <div className="row-between">
            <span>Subtotal</span>
            <strong>R$ {money(subtotalCents)}</strong>
          </div>
          {order.serviceEnabled && (
            <div className="row-between" style={{ marginTop: 6 }}>
              <span>Serviço (10%)</span>
              <strong>R$ {money(serviceCents)}</strong>
            </div>
          )}
          <div className="row-between" style={{ marginTop: 12, fontSize: "1.1rem" }}>
            <span>Total</span>
            <strong>R$ {money(totalCents)}</strong>
          </div>
          <div className="field" style={{ marginTop: 20 }}>
            <label className="label" htmlFor="payment-method">Forma de pagamento</label>
            <select
              id="payment-method"
              className="select"
              value={paymentMethod}
              disabled={busy || !canClose}
              onChange={(event) => {
                setPaymentMethod(event.target.value);
                setCloseError(null);
              }}
            >
              <option value="">Selecione a forma de pagamento</option>
              {Object.entries(paymentLabels).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </div>
        </div>

        {closeError && <div className="card card-soft section" role="alert">{closeError}</div>}
        {order.status === "WAITING_PAYMENT" && <p className="muted">Esta comanda está no caixa e também pode ser fechada pelo garçom.</p>}
        {order.status === "CANCELED" && <p role="status">Esta comanda foi cancelada. Volte para as mesas para continuar.</p>}
        {hasPendingKitchen && <p className="muted">Aguarde a cozinha finalizar os itens enviados para fechar a comanda.</p>}
        <div className="row" style={{ marginTop: 8, alignItems: "stretch" }}>
          {canEdit && (
            <button
              onClick={sendToKitchen}
              className="btn btn-secondary"
              disabled={
                busy || !hasActiveItems
              }
            >
              {sendingToKitchen ? "Enviando..." : "Enviar para cozinha"}
            </button>
          )}
          {canEdit && (
            <button
              onClick={requestCheckout}
              className="btn btn-ghost"
              disabled={busy || !hasActiveItems || hasPendingKitchen}
            >
              {requestingCheckout ? "Enviando..." : "Enviar para caixa"}
            </button>
          )}
          <button
            onClick={finishOrder}
            className="btn btn-success"
            disabled={busy || !canClose || !hasActiveItems || !paymentMethod || hasPendingKitchen}
          >
            {closingOrder ? "Fechando..." : "Fechar comanda"}
          </button>
        </div>
      </main>
    </>
  );
}

export default function MesaPage({ params }: { params: Promise<{ tableId: string }> | { tableId: string } }) {
  return (
    <ProtectedRoute requiredRoles={["GARCOM", "ADMIN"]}>
      <MesaPageContent params={params} />
    </ProtectedRoute>
  );
}
