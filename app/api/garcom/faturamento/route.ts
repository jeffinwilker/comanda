import type { NextRequest } from "next/server";
import { getPresetRange, parseDateInput, type DateRange } from "@/lib/date-range";
import { getTenantContextById } from "@/lib/tenant";
import type { WaiterRevenue } from "@/lib/waiter-revenue";
import { readWaiterSession } from "@/lib/waiter-session";

type PeriodInput = { period?: unknown; startDate?: unknown; endDate?: unknown };

function resolveRange(input: PeriodInput | null): DateRange | null {
  if (!input) return null;
  const { period, startDate, endDate } = input;
  if (period === "today" || period === "week" || period === "month") return getPresetRange(period);
  if (period === "custom" && typeof startDate === "string" && typeof endDate === "string") {
    return { start: startDate, end: endDate };
  }
  return null;
}

// POST keeps this personal summary outside the PWA's offline GET cache.
export async function POST(request: NextRequest) {
  try {
    const session = readWaiterSession(request);
    if (!session) {
      return Response.json({ error: "Entre novamente para consultar seu faturamento." }, { status: 401 });
    }

    const range = resolveRange(await request.json().catch(() => null));
    const start = parseDateInput(range?.start);
    const end = parseDateInput(range?.end);
    if (!range || !start || !end || start > end) {
      return Response.json({ error: "Informe um período válido. A data inicial deve ser igual ou anterior à data final." }, { status: 400 });
    }
    end.setDate(end.getDate() + 1);
    end.setHours(0, 0, 0, 0);

    const ctx = await getTenantContextById(session.companyId);
    const waiter = await ctx?.tenant.user.findFirst({
      where: { id: session.userId, companyId: session.companyId, role: "GARCOM", isActive: true },
      select: { id: true },
    });
    if (!ctx || !waiter) {
      return Response.json({ error: "O resumo está disponível para garçons ativos." }, { status: 403 });
    }

    const totals = await ctx.tenant.order.aggregate({
      where: {
        companyId: session.companyId,
        userId: waiter.id,
        status: "CLOSED",
        closedAt: { gte: start, lt: end },
      },
      _count: { _all: true },
      _sum: { totalCents: true, serviceCents: true },
    });

    const orderCount = totals._count._all;
    const totalCents = totals._sum.totalCents ?? 0;
    const revenue: WaiterRevenue = {
      range,
      totalCents,
      serviceCents: totals._sum.serviceCents ?? 0,
      orderCount,
      averageCents: orderCount ? Math.round(totalCents / orderCount) : 0,
    };
    return Response.json(revenue, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Erro ao consultar faturamento do garçom", error);
    return Response.json({ error: "Erro ao consultar seu faturamento. Tente novamente." }, { status: 500 });
  }
}
