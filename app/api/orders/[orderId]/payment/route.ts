import type { NextRequest } from "next/server";
import { getAuthenticatedTenant } from "@/lib/tenant";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ orderId: string }> }) {
  try {
    const ctx = await getAuthenticatedTenant(req, ["CAIXA", "ADMIN"]);
    if (ctx instanceof Response) return ctx;

    const { orderId } = await params;
    const { paymentMethod } = await req.json();

    if (!["DINHEIRO", "CARTAO", "PIX"].includes(paymentMethod)) {
      return new Response("Metodo de pagamento invalido", { status: 400 });
    }

    const order = await ctx.tenant.order.findUnique({ where: { id: orderId } });
    if (!order) return new Response("Pedido nao encontrado", { status: 400 });
    if (ctx.user.role === "CAIXA" && !["WAITING_PAYMENT", "CLOSED"].includes(order.status)) {
      return new Response("A comanda ainda não está no caixa.", { status: 403 });
    }

    const updated = await ctx.tenant.order.update({
      where: { id: orderId },
      data: { paymentMethod },
    });

    return Response.json(updated);
  } catch (error: any) {
    console.error(error);
    return new Response("Erro ao atualizar metodo de pagamento", { status: 500 });
  }
}
