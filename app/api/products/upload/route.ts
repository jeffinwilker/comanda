import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { NextRequest } from "next/server";
import { getAuthenticatedTenant } from "@/lib/tenant";

export const runtime = "nodejs";

const maxBytes = 5 * 1024 * 1024;
const multipartOverhead = 64 * 1024;
const invalidFormat = "Formato inválido. Envie uma imagem PNG, JPG, WEBP ou GIF.";

// O formato vem dos bytes do arquivo, nunca do nome ou do tipo informados pelo navegador.
function detectImageExtension(bytes: Buffer) {
  const ascii = (start: number, end: number) => bytes.toString("latin1", start, end);
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpg";
  if (bytes.length >= 6 && (ascii(0, 6) === "GIF87a" || ascii(0, 6) === "GIF89a")) return "gif";
  if (bytes.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  return null;
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await getAuthenticatedTenant(req, ["ADMIN"]);
    if (ctx instanceof Response) return ctx;

    const tooLarge = new Response("Imagem muito grande (máx. 5MB).", { status: 413 });
    if (Number(req.headers.get("content-length")) > maxBytes + multipartOverhead) return tooLarge;

    const formData = await req.formData();
    const file = formData.get("file");
    if (!file || typeof file === "string") {
      return new Response("Arquivo inválido", { status: 400 });
    }
    if (file.size > maxBytes) return tooLarge;

    const bytes = Buffer.from(await file.arrayBuffer());
    const extension = detectImageExtension(bytes);
    if (!extension) return new Response(invalidFormat, { status: 415 });

    const fileName = `${randomUUID()}.${extension}`;
    const folderName = new Date().toISOString().slice(0, 10);
    const uploadDir = path.join(process.cwd(), "public", "uploads", folderName);
    await mkdir(uploadDir, { recursive: true });
    await writeFile(path.join(uploadDir, fileName), bytes, { flag: "wx" });

    return Response.json({ url: `/uploads/${folderName}/${fileName}` });
  } catch (error) {
    console.error("Erro no upload:", error);
    return new Response("Erro ao fazer upload", { status: 500 });
  }
}
