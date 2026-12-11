import type { Role } from "@prisma/client";
import type { NextRequest } from "next/server";
import { resolveCompanyId } from "@/lib/company";
import { getTenantPrisma, masterPrisma } from "@/lib/prisma";
import { readSession } from "@/lib/session";

export async function getTenantContext(req: Request) {
  const companyId = await resolveCompanyId(req);
  return companyId ? getTenantContextById(companyId) : null;
}

export async function getTenantContextById(companyId: string) {
  const company = await masterPrisma.company.findUnique({ where: { id: companyId } });
  if (!company || !company.isActive) return null;

  const tenant = getTenantPrisma(company.dbName);
  return { company, tenant };
}

export async function getAuthenticatedTenant(request: NextRequest, roles?: readonly Role[]) {
  const session = readSession(request, "comanda_session");
  if (!session) return new Response("Entre novamente para continuar.", { status: 401 });

  const ctx = await getTenantContextById(session.companyId);
  const user = await ctx?.tenant.user.findFirst({
    where: { id: session.userId, companyId: session.companyId, isActive: true },
    select: { id: true, name: true, role: true },
  });
  if (!ctx || !user) return new Response("Entre novamente para continuar.", { status: 401 });
  if (roles && !roles.includes(user.role)) {
    return new Response("Seu perfil não tem acesso a esta operação.", { status: 403 });
  }

  const requestedCompany = request.headers.get("x-company-id");
  if (requestedCompany && requestedCompany !== session.companyId) {
    return new Response("A empresa da sua sessão mudou. Atualize a página.", { status: 403 });
  }
  return { ...ctx, user };
}

export async function getTenantContextByCode(companyCode: string) {
  const code = String(companyCode || "").trim().toLowerCase();
  if (!code) return null;

  const company = await masterPrisma.company.findFirst({ where: { code, isActive: true } });
  if (!company) return null;

  const tenant = getTenantPrisma(company.dbName);
  return { company, tenant };
}
