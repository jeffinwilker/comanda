import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { setSession } from "@/lib/session";
import { requireSuperAdmin } from "@/lib/super-admin";
import { getTenantContextById } from "@/lib/tenant";

export async function POST(req: NextRequest) {
  try {
    const admin = await requireSuperAdmin(req);
    if (!admin) {
      return new Response(JSON.stringify({ error: "Não autorizado" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    const body = await req.json();
    const companyId = String(body?.companyId || "").trim();
    if (!companyId) {
      return new Response(JSON.stringify({ error: "Empresa inválida" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const ctx = await getTenantContextById(companyId);
    if (!ctx) {
      return new Response(JSON.stringify({ error: "Empresa não encontrada" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }

    const { company, tenant } = ctx;
    let user = await tenant.user.findFirst({
      where: { companyId: company.id, role: "ADMIN", isActive: true },
    });

    if (!user) {
      user = await tenant.user.create({
        data: {
          name: "Admin",
          username: "admin",
          pin: randomBytes(16).toString("hex"),
          role: "ADMIN",
          isActive: true,
          companyId: company.id,
        },
      });
    }

    const response = NextResponse.json({
      id: user.id,
      name: user.name,
      role: user.role,
      companyId: company.id,
      companyName: company.name,
    });
    setSession(response, "comanda_session", { userId: user.id, companyId: company.id });
    return response;
  } catch (error: any) {
    console.error("Erro em POST /api/super-admin/impersonate:", error);
    return new Response(JSON.stringify({ error: "Erro ao acessar empresa" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
