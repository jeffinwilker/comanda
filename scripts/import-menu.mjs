import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { PrismaClient } from "@prisma/client";

function normalizeName(value) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().replace(/\s+/g, " ").toLowerCase();
}

export function validateMenu(menu) {
  if (!Array.isArray(menu?.categories) || !menu.categories.length) {
    throw new Error("Cardápio sem categorias.");
  }
  const categories = new Set();
  const products = new Set();
  for (const category of menu.categories) {
    if (typeof category.name !== "string" || !category.name.trim() || !Array.isArray(category.items) || !category.items.length) {
      throw new Error("Categoria inválida no cardápio.");
    }
    const categoryKey = normalizeName(category.name);
    if (categories.has(categoryKey)) throw new Error(`Categoria repetida: ${category.name}`);
    categories.add(categoryKey);
    for (const item of category.items) {
      if (typeof item.name !== "string" || !item.name.trim() || !Number.isInteger(item.priceCents) || item.priceCents <= 0 || item.priceCents > 2147483647) {
        throw new Error(`Produto ou preço inválido na categoria ${category.name}.`);
      }
      const productKey = normalizeName(item.name);
      if (products.has(productKey)) throw new Error(`Produto repetido: ${item.name}`);
      products.add(productKey);
    }
  }
  return { categories: categories.size, products: products.size };
}

export function verifyTenantIdentity(company, tenantCompany, databaseName) {
  if (!company?.isActive) throw new Error("Empresa não encontrada ou desativada.");
  if (databaseName !== company.dbName) throw new Error("A conexão não corresponde ao banco da empresa. Importação cancelada.");
  if (!tenantCompany || tenantCompany.id !== company.id || tenantCompany.code !== company.code || tenantCompany.dbName !== company.dbName || !tenantCompany.isActive) {
    throw new Error("O banco não pertence à empresa selecionada ou não foi provisionado corretamente.");
  }
}

export async function planMenuImport(db, companyId, menu, stockQty) {
  validateMenu(menu);
  if (!Number.isSafeInteger(stockQty) || stockQty < 0 || stockQty > 2147483647) {
    throw new Error("Estoque inicial inválido.");
  }
  const [existingCategories, existingProducts, existingCodes] = await Promise.all([
    db.category.findMany({ where: { companyId }, select: { id: true, name: true, isActive: true } }),
    db.product.findMany({ where: { companyId }, select: { id: true, name: true, priceCents: true, stockQty: true, isActive: true } }),
    db.product.findMany({ select: { code: true } }),
  ]);
  const categoriesByName = new Map();
  for (const category of existingCategories) {
    const key = normalizeName(category.name);
    if (categoriesByName.has(key)) throw new Error(`Há categorias duplicadas no banco: ${category.name}. Corrija antes de importar.`);
    categoriesByName.set(key, category);
  }
  const productsByName = new Map(existingProducts.map((product) => [normalizeName(product.name), product]));
  const usedCodes = new Set(existingCodes.map((product) => product.code));
  let nextCode = 0;
  const allocateCode = () => {
    while (nextCode < 10000) {
      const code = String(nextCode++).padStart(4, "0");
      if (!usedCodes.has(code)) {
        usedCodes.add(code);
        return code;
      }
    }
    throw new Error("Não há códigos de produto disponíveis.");
  };
  const newCategories = [];
  const newProducts = [];
  const skippedProducts = [];
  for (const category of menu.categories) {
    const categoryKey = normalizeName(category.name);
    const existingCategory = categoriesByName.get(categoryKey);
    if (existingCategory && !existingCategory.isActive) {
      throw new Error(`A categoria ${existingCategory.name} está desativada. Revise antes de importar.`);
    }
    if (!existingCategory) newCategories.push(category.name.trim());
    for (const item of category.items) {
      const existingProduct = productsByName.get(normalizeName(item.name));
      if (existingProduct) {
        skippedProducts.push({ name: item.name, currentPriceCents: existingProduct.priceCents, menuPriceCents: item.priceCents });
        continue;
      }
      newProducts.push({ categoryName: category.name.trim(), name: item.name.trim(), priceCents: item.priceCents, stockQty, code: allocateCode() });
    }
  }
  return { categoriesByName, newCategories, newProducts, skippedProducts };
}

export async function applyMenuImport(tx, companyId, menu, stockQty) {
  await tx.$queryRaw`SELECT "id" FROM "Company" WHERE "id" = ${companyId} FOR UPDATE`;
  const company = await tx.company.findUnique({ where: { id: companyId } });
  if (!company?.isActive) throw new Error("Empresa não encontrada ou desativada no banco selecionado.");
  const plan = await planMenuImport(tx, companyId, menu, stockQty);
  const categoryIds = new Map([...plan.categoriesByName].map(([key, category]) => [key, category.id]));
  for (const name of plan.newCategories) {
    const category = await tx.category.create({ data: { name, companyId, isActive: true } });
    categoryIds.set(normalizeName(name), category.id);
  }
  for (const item of plan.newProducts) {
    await tx.product.create({
      data: {
        companyId,
        categoryId: categoryIds.get(normalizeName(item.categoryName)),
        name: item.name,
        priceCents: item.priceCents,
        code: item.code,
        stockQty: item.stockQty,
        stockMin: 0,
        isActive: true,
      },
    });
  }
  return { createdCategories: plan.newCategories.length, createdProducts: plan.newProducts.length, skippedProducts: plan.skippedProducts };
}

async function main() {
  const { values } = parseArgs({
    options: {
      company: { type: "string" },
      stock: { type: "string", default: "10" },
      apply: { type: "boolean", default: false },
      help: { type: "boolean", default: false },
    },
    strict: true,
    allowPositionals: false,
  });
  if (values.help) {
    console.log("Uso: node --env-file=.env scripts/import-menu.mjs --company 0001 --stock 10 [--apply]");
    console.log("Sem --apply, apenas mostra a prévia. Estoques e preços existentes são preservados.");
    return;
  }
  const companyCode = values.company?.trim().toLowerCase();
  if (!companyCode) throw new Error("Informe o código exato da empresa com --company.");
  if (!/^(0|[1-9]\d*)$/.test(values.stock) || Number(values.stock) > 2147483647) {
    throw new Error("Informe --stock como um número inteiro não negativo.");
  }
  const stockQty = Number(values.stock);
  const masterUrl = process.env.MASTER_DATABASE_URL;
  const template = process.env.TENANT_DATABASE_URL_TEMPLATE;
  if (!masterUrl || !template?.includes("{db}")) throw new Error("Confira MASTER_DATABASE_URL e TENANT_DATABASE_URL_TEMPLATE no .env.");
  const menu = JSON.parse(fs.readFileSync(new URL("./data/espetinho-do-jardim.json", import.meta.url), "utf8"));
  const menuCounts = validateMenu(menu);
  const master = new PrismaClient({ datasources: { db: { url: masterUrl } } });
  let tenant;
  try {
    const company = await master.company.findUnique({ where: { code: companyCode } });
    if (!company?.isActive) throw new Error("Empresa não encontrada ou desativada. Confira o código informado.");
    const masterDatabase = decodeURIComponent(new URL(masterUrl).pathname.slice(1));
    if (company.dbName === masterDatabase) throw new Error("O banco da empresa não pode ser o banco mestre.");
    const tenantUrl = template.replaceAll("{db}", encodeURIComponent(company.dbName));
    if (decodeURIComponent(new URL(tenantUrl).pathname.slice(1)) !== company.dbName) throw new Error("Template de conexão inválido para o banco da empresa.");
    tenant = new PrismaClient({ datasources: { db: { url: tenantUrl } } });
    const [databaseRows, tenantCompany] = await Promise.all([
      tenant.$queryRaw`SELECT current_database() AS name`,
      tenant.company.findUnique({ where: { id: company.id } }),
    ]);
    verifyTenantIdentity(company, tenantCompany, databaseRows[0]?.name);
    console.log(`Empresa: ${company.name} | Código: ${company.code} | Banco: ${company.dbName}`);
    console.log(`Cardápio: ${menuCounts.products} produtos em ${menuCounts.categories} categorias. Estoque inicial dos novos produtos: ${stockQty}.`);
    for (const note of menu.excluded || []) console.log(note);
    if (!values.apply) {
      const plan = await planMenuImport(tenant, company.id, menu, stockQty);
      console.table(plan.newProducts.map((item) => ({ Categoria: item.categoryName, Produto: item.name, "Preço (R$)": (item.priceCents / 100).toFixed(2), Estoque: item.stockQty })));
      console.log(`Prévia: ${plan.newCategories.length} categorias novas, ${plan.newProducts.length} produtos novos, ${plan.skippedProducts.length} produtos existentes preservados.`);
      console.log("Para gravar, repita o comando acrescentando --apply.");
      return;
    }
    const result = await tenant.$transaction((tx) => applyMenuImport(tx, company.id, menu, stockQty), { timeout: 30000, maxWait: 10000 });
    console.log(`Importação concluída: ${result.createdCategories} categorias e ${result.createdProducts} produtos criados.`);
    console.log(`${result.skippedProducts.length} produtos já existentes preservados, sem reposição de estoque nem mudança de preço.`);
    for (const item of result.skippedProducts) {
      if (item.currentPriceCents !== item.menuPriceCents) console.log(`Preço existente preservado para ${item.name}; revise no painel se desejar usar o preço da foto.`);
    }
  } finally {
    if (tenant) await tenant.$disconnect();
    await master.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => {
    const messages = {
      P1000: "Credenciais do PostgreSQL inválidas. Confira as conexões no .env.",
      P1001: "Não foi possível conectar ao PostgreSQL.",
      P2021: "O banco da empresa está sem tabelas. Use Provisionar banco no Super Admin antes da importação.",
      P2002: "Conflito de cadastro. A importação foi revertida; confira os dados e tente novamente.",
    };
    console.error(messages[error.code] || String(error.message).replace(/postgres(?:ql)?:\/\/[^\s"'<>]+/gi, "[conexão protegida]"));
    process.exitCode = 1;
  });
}
