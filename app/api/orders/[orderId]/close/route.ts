import { PaymentMethod } from "@prisma/client";
import type { NextRequest } from "next/server";
import { closeOrder, CloseOrderError } from "@/lib/close-order";
import { getAuthenticatedTenant } from "@/lib/tenant";

export async function POST(req: NextRequest, { params }: { params: Promise<{ orderId: string }> }) {
  try {
    const ctx = await getAuthenticatedTenant(req, ["GARCOM", "ADMIN"]);
    if (ctx instanceof Response) return ctx;

    const { orderId } = await params;
    const content = await req.text();
    let paymentMethod: unknown;
    try {
      paymentMethod = content.trim() ? JSON.parse(content)?.paymentMethod : undefined;
    } catch {
      return new Response("Dados de pagamento inválidos", { status: 400 });
    }
    if (paymentMethod !== undefined && !Object.values(PaymentMethod).includes(paymentMethod as PaymentMethod)) {
      return new Response("Forma de pagamento inválida", { status: 400 });
    }

    const { closed, printJob } = await ctx.tenant.$transaction((tx) =>
      closeOrder(tx, orderId, ctx.user, paymentMethod as PaymentMethod | undefined)
    );
    return Response.json({ closed, printJob });
  } catch (error) {
    if (error instanceof CloseOrderError) {
      return new Response(error.message, { status: error.status });
    }
    console.error("Erro ao fechar comanda", error);
    return new Response("Erro ao fechar a comanda. Tente novamente.", { status: 500 });
  }
}
