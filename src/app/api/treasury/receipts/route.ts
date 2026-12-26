import { randomUUID } from "node:crypto";
import { type NextRequest } from "next/server";
import { ApiError, jsonError, requireRole, requireUser } from "@/lib/api-auth";
import { checkRateLimit, jsonNoStore, rateLimitResponse } from "@/lib/security";

export const dynamic = "force-dynamic";

const MAX_RECEIPT_BYTES = 8 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

function matchesMagicBytes(bytes: Uint8Array, mimeType: string): boolean {
  if (bytes.length < 12) return false;
  if (mimeType === "image/jpeg") {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mimeType === "image/png") {
    return (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47
    );
  }
  if (mimeType === "image/webp") {
    return (
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    );
  }
  if (mimeType === "application/pdf") {
    return (
      bytes[0] === 0x25 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x44 &&
      bytes[3] === 0x46 &&
      bytes[4] === 0x2d
    );
  }
  return false;
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireUser(request);
    requireRole(user, ["treasurer", "pastor"]);
    if (!user.assembly_id) {
      throw new ApiError("Aucune assemblée n’est associée à votre profil.", 403);
    }

    const limit = checkRateLimit(`receipt-upload:${user.firebase_uid}`, 20, 15 * 60 * 1000);
    if (!limit.allowed) {
      return rateLimitResponse(limit.retryAfterSec, "Trop d’envois de justificatifs. Réessayez plus tard.");
    }

    const supabaseUrl = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
    const bucket = process.env.SUPABASE_STORAGE_BUCKET?.trim() || "justificatifs";
    if (!supabaseUrl || !supabaseServiceKey) {
      throw new ApiError(
        "Le stockage des justificatifs (Supabase Storage) n’est pas encore configuré sur le serveur.",
        503,
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      throw new ApiError("Veuillez joindre une pièce justificative valide.");
    }
    if (file.size === 0 || file.size > MAX_RECEIPT_BYTES) {
      throw new ApiError("Le justificatif doit faire entre 1 octet et 8 Mo.");
    }
    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      throw new ApiError("Format non autorisé. Utilisez une image JPG, PNG, WEBP ou un fichier PDF.");
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (!matchesMagicBytes(buffer, file.type)) {
      throw new ApiError("Le contenu du fichier ne correspond pas au format annoncé.");
    }

    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80) || "justificatif";
    const objectPath = `justificatifs/${user.assembly_id}/${user.firebase_uid}/${randomUUID()}-${safeName}`;
    const uploadEndpoint = `${supabaseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${objectPath}`;

    const uploadHeaders: Record<string, string> = {
      apikey: supabaseServiceKey,
      "content-type": file.type,
      "x-upsert": "false",
    };
    if (!supabaseServiceKey.startsWith("sb_secret_")) {
      uploadHeaders.authorization = `Bearer ${supabaseServiceKey}`;
    }

    const uploadResponse = await fetch(uploadEndpoint, {
      method: "POST",
      headers: uploadHeaders,
      body: buffer,
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });

    if (!uploadResponse.ok) {
      console.error("Erreur upload Supabase Storage:", uploadResponse.status);
      throw new ApiError("Impossible d’enregistrer la pièce justificative pour le moment.", 502);
    }

    const receiptUrl = `${supabaseUrl}/storage/v1/object/public/${encodeURIComponent(bucket)}/${objectPath}`;
    return jsonNoStore({ receiptUrl }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
