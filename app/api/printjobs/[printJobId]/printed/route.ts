import type { NextRequest } from "next/server";
import { closeOrder, CloseOrderError } from "@/lib/close-order";
import { activeOrderWhere } from "@/lib/order-access";
import { getAuthenticatedTenant } from "@/lib/tenant";

export async function POST(req: NextRequest, { params }: { params: Promise<{ printJobId: string }> }) {
  try {
    const ctx = await getAuthenticatedTenant(req, ["CAIXA", "ADMIN"]);
    if (ctx instanceof Response) return ctx;

    const { printJobId } = await params;

    const result = await ctx.tenant.$transaction(async (tx) => {
      const printJob = await tx.printJob.findUnique({
        where: { id: printJobId },
      });

      if (!printJob) {
        throw new CloseOrderError("Cupom não encontrado", 404);
      }

      const { closed, closedNow } = await closeOrder(tx, printJob.orderId, ctx.user);
      if (closedNow) {
        await tx.order.updateMany({
          where: {
            tableId: closed.tableId,
            ...activeOrderWhere,
            id: { not: printJob.orderId },
          },
          data: { status: "CANCELED", closedAt: new Date() },
        });
      }

      const updated = await tx.printJob.update({
        where: { id: printJobId },
        data: { status: "PRINTED", printedAt: new Date() },
      });

      return { printJob: updated };
    });

    return Response.json(result);
  } catch (error) {
    if (error instanceof CloseOrderError) {
      return new Response(error.message, { status: error.status });
    }
    console.error("Erro ao fechar pedido", error);
    return new Response("Erro ao fechar pedido", { status: 500 });
  }
}

