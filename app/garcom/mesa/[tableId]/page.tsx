"use client";

import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { PaymentMethod } from "@prisma/client";
import { PaymentMethodPicker, paymentLabels } from "@/app/payment-method-picker";
import { ProtectedRoute } from "@/app/protected-route";
import { useAuth } from "@/app/auth-context";
import { WaiterShell } from "../../waiter-shell";
import menuStyles from "./order-menu.module.css";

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
  paymentMethod?: PaymentMethod | null;
  totalCents?: number | null;
};
type ItemAddition = { productId: string; qty: number; note: string | null } | { repeatItemId: string };
type MesaPageProps = { params: Promise<{ tableId: string }> };

function normalizeSearch(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function MesaPageContent({ params }: MesaPageProps) {
  const { user, getCompanyHeaders } = useAuth();
  const router = useRouter();

  const [order, setOrder] = useState<Order | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [productId, setProductId] = useState("");
  const [productQuery, setProductQuery] = useState("");
  const [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [categoryId, setCategoryId] = useState("all");
  const [qty, setQty] = useState("1");
  const [note, setNote] = useState("");
  const [addItemError, setAddItemError] = useState<string | null>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const menuDialog = useRef<HTMLDialogElement>(null);
  const menuResults = useRef<HTMLDivElement>(null);
  const [tableId, setTableId] = useState<string | null>(null);
  const [loadingOrder, setLoadingOrder] = useState(true);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [cancelItemId, setCancelItemId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [canceling, setCanceling] = useState(false);
  const [addingItem, setAddingItem] = useState(false);
  const [repeatingItemId, setRepeatingItemId] = useState<string | null>(null);
  const [sendingToKitchen, setSendingToKitchen] = useState(false);
  const [savingService, setSavingService] = useState(false);
  const [requestingCheckout, setRequestingCheckout] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | "">("");
  const [closingOrder, setClosingOrder] = useState(false);
  const [closeError, setCloseError] = useState<string | null>(null);
  const busy = addingItem || Boolean(repeatingItemId) || canceling || sendingToKitchen || savingService || requestingCheckout || closingOrder;

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(id);
  }, [toast]);

  function money(cents: number) {
    return (cents / 100).toFixed(2).replace(".", ",");
  }

  async function loadOrder(tid: string) {
    setLoadingOrder(true);
    setOrder(null);
    setError(null);
    setForbidden(false);
    try {
      if (!tid) throw new Error("tableId não foi fornecido");
      const res = await fetch("/api/orders/open", {
        method: "POST",
        headers: getCompanyHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ tableId: tid }),
      });
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      if (res.status === 403) setForbidden(true);
      if (!res.ok) throw new Error(await res.text());
      const data: Order = await res.json();
      setOrder(data);
      setPaymentMethod(data.paymentMethod || "");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao carregar a comanda");
    } finally {
      setLoadingOrder(false);
    }
  }

  async function reloadOrder(orderId: string) {
    const res = await fetch(`/api/orders/${orderId}`, { cache: "no-store", headers: getCompanyHeaders() });
    if (!res.ok) throw new Error(await res.text());
    setOrder(await res.json());
  }

  async function loadProducts() {
    setLoadingProducts(true);
    try {
      const res = await fetch("/api/products?available=1", { cache: "no-store", headers: getCompanyHeaders() });
      if (!res.ok) throw new Error("Erro ao carregar produtos");
      setProducts(await res.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao carregar produtos");
    } finally {
      setLoadingProducts(false);
    }
  }

  useEffect(() => {
    const resolveParams = async () => {
      const { tableId: tid } = await params;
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
        if (canceled) return;
        if (response.status === 401) {
          router.replace("/login");
        } else if (response.status === 403) {
          const message = await response.text();
          if (!canceled) {
            setOrder(null);
            setForbidden(true);
            setError(message);
          }
        } else if (response.ok) {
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
  }, [order?.id, order?.status, busy, getCompanyHeaders, router]);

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

  const visibleProducts = useMemo(() => {
    const terms = normalizeSearch(productQuery).match(/\S+/g) ?? [];
    return products.filter((product) => {
      if (categoryId !== "all" && product.categoryId !== categoryId) return false;
      const name = normalizeSearch(product.name);
      return terms.every((term) => name.includes(term));
    });
  }, [products, categoryId, productQuery]);
  const selectedProduct = visibleProducts.find((product) => product.id === productId);

  useEffect(() => {
    menuResults.current?.scrollTo(0, 0);
  }, [categoryId, productQuery]);

  function openItemMenu(event: MouseEvent<HTMLButtonElement>) {
    menuButton.current = event.currentTarget;
    setProductId("");
    setProductQuery("");
    setCategoryId("all");
    setQty("1");
    setNote("");
    setAddItemError(null);
    menuDialog.current?.showModal();
    menuResults.current?.scrollTo(0, 0);
  }

  async function saveOrderItem(orderId: string, addition: ItemAddition) {
    const res = await fetch(`/api/orders/${orderId}/items`, {
      method: "POST",
      headers: getCompanyHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify(addition),
    });
    if (!res.ok) throw new Error((await res.text()) || "Erro ao adicionar item");
    const savedItem: OrderItem = await res.json();
    setOrder((current) => {
      if (!current || current.id !== orderId) return current;
      const items = [...current.items];
      const index = items.findIndex((item) => item.id === savedItem.id);
      if (index === -1) items.push(savedItem);
      else items[index] = savedItem;
      return { ...current, items };
    });
  }

  async function addItem(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!order || busy || !canEdit || !selectedProduct) return;
    const quantity = Number(qty);
    if (!Number.isInteger(quantity) || quantity < 1) return;

    try {
      setAddingItem(true);
      setAddItemError(null);
      await saveOrderItem(order.id, { productId: selectedProduct.id, qty: quantity, note: note.trim() || null });
      menuDialog.current?.close();
      setToast(`${selectedProduct.name} adicionado!`);
    } catch (e) {
      setAddItemError(e instanceof Error ? e.message : "Erro ao adicionar item");
    } finally {
      setAddingItem(false);
    }
  }

  async function repeatItem(item: OrderItem) {
    if (!order || busy || !canEdit || item.canceledAt) return;
    setRepeatingItemId(item.id);
    try {
      await saveOrderItem(order.id, { repeatItemId: item.id });
      setToast(`Mais 1 unidade de ${item.product.name} na comanda.`);
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Erro ao repetir item");
    } finally {
      setRepeatingItemId(null);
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
        body: JSON.stringify({ itemId, reason: reason || null }),
      });
      if (!res.ok) throw new Error(await res.text());
      await reloadOrder(order.id);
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
      await reloadOrder(order.id);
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

  async function releaseTable() {
    if (!order || busy || !canClose || hasActiveItems) return;
    setClosingOrder(true);
    setCloseError(null);
    try {
      const res = await fetch(`/api/orders/${order.id}`, { method: "DELETE", headers: getCompanyHeaders() });
      if (!res.ok) throw new Error(await res.text());
      router.replace("/garcom");
    } catch (error) {
      setCloseError(error instanceof Error ? error.message : "Erro ao liberar a mesa");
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
      router.push("/garcom");
    } catch (error) {
      setCloseError(error instanceof Error ? error.message : "Erro ao enviar a comanda para o caixa");
    } finally {
      setRequestingCheckout(false);
    }
  }

  if (loadingOrder || loadingProducts) {
    return (
      <WaiterShell section="order" narrow>
        <h1 className="page-title">Mesa</h1>
        <p className="page-subtitle" role="status">Carregando dados da comanda.</p>
      </WaiterShell>
    );
  }

  if (error && forbidden) {
    return (
      <WaiterShell section="order" narrow>
        <h1 className="page-title">Mesa em atendimento</h1>
        <div className="card card-soft">
          <p role="alert">{error}</p>
          <div className="row">
            <Link href="/garcom" className="btn btn-primary">Voltar para mesas</Link>
          </div>
        </div>
      </WaiterShell>
    );
  }

  if (error) {
    return (
      <WaiterShell section="order" narrow>
        <h1 className="page-title">Mesa</h1>
        <div className="card card-soft">
          <p role="alert">{error}</p>
          <div className="row">
            <Link href="/garcom" className="btn btn-ghost">Voltar para mesas</Link>
            <button onClick={() => tableId && (loadProducts(), loadOrder(tableId))} className="btn btn-ghost">
              Tentar novamente
            </button>
          </div>
        </div>
      </WaiterShell>
    );
  }

  if (!order) return <WaiterShell section="order" narrow><p role="status">Carregando pedido…</p></WaiterShell>;

  const headerName = order.table?.name || tableId || "";
  const displayTitle = headerName.toLowerCase().startsWith("mesa") ? headerName : `Mesa ${headerName}`;

  if (order.status === "CLOSED") {
    return (
      <WaiterShell section="order" narrow>
        <h1 className="page-title">Comanda fechada</h1>
        <p className="page-subtitle">{headerName} · Comanda {order.code}</p>
        <div className="card card-strong stack" role="status">
          <div className={menuStyles.totalLine}>
            <span>Total pago</span>
            <strong>R$ {money(order.totalCents ?? totalCents)}</strong>
          </div>
          <div className={menuStyles.totalLine}>
            <span>Forma de pagamento</span>
            <strong>{order.paymentMethod && (paymentLabels[order.paymentMethod] ?? order.paymentMethod)}</strong>
          </div>
        </div>
        <div className="row section">
          <Link href="/garcom" className="btn btn-success">Voltar para mesas</Link>
          <a href={`/print/order?orderId=${order.id}`} target="_blank" rel="noopener noreferrer" className="btn btn-ghost">
            Ver cupom
          </a>
        </div>
      </WaiterShell>
    );
  }

  const addButtonProps = {
    type: "button",
    "aria-haspopup": "dialog",
    "aria-controls": "order-menu",
    disabled: busy && !addingItem,
    onClick: openItemMenu,
  } as const;

  return (
    <>
      {toast && <div className={`toast toast-center ${menuStyles.notice}`} role="status">{toast}</div>}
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
      <WaiterShell
        section="order"
        narrow
        className={canEdit ? menuStyles.withFab : undefined}
        action={canEdit && (
          <button {...addButtonProps} data-primary="">
            <span className={menuStyles.plus} aria-hidden="true">+</span>
            Adicionar item
          </button>
        )}
      >
        <Link href="/garcom" className="back-link">← Voltar para mesas</Link>
        <h1 className="page-title">{displayTitle}</h1>
        {order.code && <p className="muted">Comanda {order.code}</p>}

        <div className={`card section ${menuStyles.serviceCard}`}>
          <label className={menuStyles.serviceToggle}>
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
                const canRepeat = canEdit && !isCanceled;
                const canCancel = canRepeat && !it.preparedAt;
                const status = isCanceled ? "Cancelado" : it.preparedAt ? "Pronto" : it.sentToKitchenAt ? "Na cozinha" : "A enviar";
                return (
                  <div key={it.id} className={`card list-item ${menuStyles.itemCard}`}>
                    <div className={menuStyles.itemDetails}>
                      <div className={menuStyles.itemTitle}>
                        <strong className={isCanceled ? menuStyles.canceledItem : undefined}>{it.qty}x {it.product.name}</strong>
                        {canRepeat && (
                          <button
                            type="button"
                            className={`btn btn-ghost ${menuStyles.repeatButton}`}
                            aria-label={`Adicionar mais 1 unidade de ${it.product.name}`}
                            aria-busy={repeatingItemId === it.id}
                            onClick={() => repeatItem(it)}
                            disabled={busy}
                          >
                            {repeatingItemId === it.id ? "…" : "+1"}
                          </button>
                        )}
                      </div>
                      {it.note && <div className="muted">Obs: {it.note}</div>}
                      {isCanceled && it.canceledReason && it.canceledBy !== "COZINHA" ? (
                        <div className="muted">Motivo: {it.canceledReason}</div>
                      ) : null}
                      <div className="muted">R$ {money(it.qty * it.product.priceCents)}</div>
                      <span className={`badge badge-neutral ${menuStyles.itemStatus}`}>{status}</span>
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

        <div className={`card card-strong section ${menuStyles.totals}`}>
          <div className={menuStyles.totalLine}>
            <span>Subtotal</span>
            <strong>R$ {money(subtotalCents)}</strong>
          </div>
          {order.serviceEnabled && (
            <div className={menuStyles.totalLine}>
              <span>Serviço (10%)</span>
              <strong>R$ {money(serviceCents)}</strong>
            </div>
          )}
          <div className={`${menuStyles.totalLine} ${menuStyles.grandTotal}`}>
            <span>Total</span>
            <strong>R$ {money(totalCents)}</strong>
          </div>
          <div className={menuStyles.payment}>
            <PaymentMethodPicker
              value={paymentMethod}
              disabled={busy || !canClose}
              onChange={(method) => {
                setPaymentMethod(method);
                setCloseError(null);
              }}
            />
          </div>
        </div>

        {closeError && <div className="card card-soft section" role="alert">{closeError}</div>}
        {order.status === "WAITING_PAYMENT" && <p className="muted">Esta comanda está no caixa e também pode ser fechada pelo garçom.</p>}
        {order.status === "CANCELED" && <p role="status">Esta comanda foi cancelada. Volte para as mesas para continuar.</p>}
        {hasPendingKitchen && <p className="muted">Aguarde a cozinha finalizar os itens enviados para fechar a comanda.</p>}
        <div className={`row ${menuStyles.orderActions}`}>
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
          {canClose && !hasActiveItems ? (
            <button onClick={releaseTable} className={`btn btn-success ${menuStyles.closeOrder}`} disabled={busy}>
              {closingOrder ? "Liberando..." : "Liberar mesa"}
            </button>
          ) : (
            <button
              onClick={finishOrder}
              className={`btn btn-success ${menuStyles.closeOrder}`}
              disabled={busy || !canClose || !paymentMethod || hasPendingKitchen}
            >
              {closingOrder ? "Fechando..." : "Fechar comanda"}
            </button>
          )}
        </div>
      </WaiterShell>
      {canEdit && (
        <>
          <button
            {...addButtonProps}
            className={`btn btn-success ${menuStyles.fab}${user?.role === "GARCOM" ? ` ${menuStyles.desktopFab}` : ""}`}
          >
            <span className={menuStyles.plus} aria-hidden="true">+</span>
            Adicionar item
          </button>
          <dialog
            id="order-menu"
            ref={menuDialog}
            className={menuStyles.dialog}
            aria-labelledby="order-menu-title"
            onClose={() => menuButton.current?.focus({ preventScroll: true })}
            onCancel={(event) => {
              if (addingItem) event.preventDefault();
            }}
          >
            <form className={menuStyles.form} onSubmit={addItem}>
              <div className={menuStyles.header}>
                <h2 id="order-menu-title">Cardápio</h2>
                <button type="button" className="btn btn-ghost" disabled={addingItem} onClick={() => menuDialog.current?.close()}>
                  Fechar
                </button>
              </div>

              <div className={menuStyles.filters}>
                <div className="field">
                  <label className="label" htmlFor="item-search">Buscar produto</label>
                  <input
                    id="item-search"
                    type="search"
                    className="input"
                    placeholder="Nome do produto"
                    value={productQuery}
                    disabled={busy}
                    onChange={(event) => setProductQuery(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") event.preventDefault();
                    }}
                  />
                </div>
                <div className="field">
                  <label className="label" htmlFor="item-category">Categoria</label>
                  <select
                    id="item-category"
                    className="select"
                    value={categoryId}
                    disabled={busy}
                    onChange={(event) => setCategoryId(event.target.value)}
                  >
                    <option value="all">Todas</option>
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>{category.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div ref={menuResults} className={menuStyles.results}>
                {visibleProducts.length ? (
                  <fieldset className={menuStyles.grid} disabled={busy}>
                    <legend className="sr-only">Produtos do cardápio</legend>
                    {visibleProducts.map((product) => (
                      <label key={product.id} className={menuStyles.product}>
                        <span className={menuStyles.productDetails}>
                          <strong>{product.name}</strong>
                          <span className="muted">R$ {money(product.priceCents)}</span>
                        </span>
                        <input
                          type="radio"
                          name="menu-product"
                          value={product.id}
                          checked={product.id === selectedProduct?.id}
                          onChange={() => {
                            setProductId(product.id);
                            setAddItemError(null);
                          }}
                        />
                      </label>
                    ))}
                  </fieldset>
                ) : (
                  <p className={`muted ${menuStyles.empty}`} role="status">
                    {products.length ? "Nenhum produto encontrado." : "Nenhum produto disponível no cardápio."}
                  </p>
                )}
              </div>

              <div className={menuStyles.details}>
                <div className="field">
                  <label className="label" htmlFor="item-qty">Quantidade</label>
                  <input
                    id="item-qty"
                    type="number"
                    min="1"
                    step="1"
                    inputMode="numeric"
                    className="input"
                    required
                    value={qty}
                    disabled={busy}
                    onChange={(event) => setQty(event.target.value)}
                  />
                </div>
                <div className="field">
                  <label className="label" htmlFor="item-note">Observação</label>
                  <input
                    id="item-note"
                    className="input"
                    value={note}
                    disabled={busy}
                    onChange={(event) => setNote(event.target.value)}
                  />
                </div>
              </div>
              {addItemError && <p className={menuStyles.error} role="alert">{addItemError}</p>}
              <button type="submit" className={`btn btn-success ${menuStyles.confirm}`} disabled={busy || !selectedProduct}>
                {addingItem ? "Adicionando..." : "Adicionar item"}
              </button>
            </form>
          </dialog>
        </>
      )}
    </>
  );
}

export default function MesaPage({ params }: MesaPageProps) {
  return (
    <ProtectedRoute requiredRoles={["GARCOM", "ADMIN"]}>
      <MesaPageContent params={params} />
    </ProtectedRoute>
  );
}
