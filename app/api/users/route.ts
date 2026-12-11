import { getAuthenticatedTenant } from "@/lib/tenant";
import { NextResponse, type NextRequest } from "next/server";

export async function GET(req: NextRequest) {
  try {
    const ctx = await getAuthenticatedTenant(req, ["ADMIN"]);
    if (ctx instanceof Response) return ctx;

    const users = await ctx.tenant.user.findMany({
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json(users, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error: any) {
    console.error("Erro em GET /api/users:", error);
    return NextResponse.json({ error: "Erro ao carregar usuarios" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await getAuthenticatedTenant(request, ["ADMIN"]);
    if (ctx instanceof Response) return ctx;

    const body = await request.json();
    const name = String(body?.name || "").trim();
    const pin = String(body?.pin || "").trim();
    const username = String(body?.username || "").trim().toLowerCase();
    const role = body?.role || "GARCOM";

    if (!name || !pin || !username) {
      return NextResponse.json({ error: "Nome, usuario e PIN sao obrigatorios" }, { status: 400 });
    }

    const user = await ctx.tenant.user.create({
      data: {
        name,
        username,
        pin,
        role,
        isActive: true,
        companyId: ctx.company.id,
      },
    });

    return NextResponse.json(user);
  } catch (error: any) {
    if (error?.code === "P2002") {
      return NextResponse.json({ error: "Usuario ja existe" }, { status: 400 });
    }
    console.error("Erro em POST /api/users:", error);
    return NextResponse.json({ error: "Erro ao criar usuario" }, { status: 500 });
  }
}
