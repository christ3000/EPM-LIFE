import { createHash } from "node:crypto";
import { type NextRequest } from "next/server";
import { z } from "zod";
import { ApiError, jsonError } from "@/lib/api-auth";
import { db, nowIso } from "@/lib/db";
import { firebaseUserByEmail } from "@/lib/firebase-admin";
import { checkRateLimit, getClientIp, jsonNoStore, rateLimitResponse, safeDocIdSchema } from "@/lib/security";

export const dynamic = "force-dynamic";

const requestSchema = z.object({
  firstName: z.string().trim().min(2).max(80),
  lastName: z.string().trim().min(2).max(80),
  birthDate: z.iso.date(),
  email: z.email().trim().max(254).transform((value) => value.toLowerCase()),
  phone: z.string().trim().min(7).max(30),
  role: z.enum(["regional_pastor", "treasurer", "pastor", "cac", "movement_leader"]),
  regionId: safeDocIdSchema,
  assemblyId: safeDocIdSchema,
});

export async function POST(request: NextRequest) {
  try {
    const clientIp = getClientIp(request);
    const limit = checkRateLimit(`registration:ip:${clientIp}`, 5, 60 * 60 * 1000);
    if (!limit.allowed) {
      return rateLimitResponse(limit.retryAfterSec, "Trop de demandes d’inscription depuis cette adresse. Réessayez plus tard.");
    }
    const parsed = requestSchema.safeParse(await request.json());
    if (!parsed.success) throw new ApiError("Vérifiez les informations saisies.");
    const input = parsed.data;
    if (input.birthDate > new Date().toISOString().slice(0, 10)) {
      throw new ApiError("La date de naissance ne peut pas être dans le futur.");
    }
    if (await firebaseUserByEmail(input.email)) {
      return jsonNoStore({ status: "received" }, { status: 202 });
    }

    const assemblyRef = db.collection("assemblies").doc(input.assemblyId);
    const claimId = createHash("sha256").update(input.email).digest("hex");
    const claimRef = db.collection("email_claims").doc(claimId);
    const requestRef = db.collection("registration_requests").doc();
    await db.runTransaction(async (transaction) => {
      const [assembly, claim] = await Promise.all([
        transaction.get(assemblyRef),
        transaction.get(claimRef),
      ]);
      if (!assembly.exists || assembly.get("region_id") !== input.regionId || assembly.get("status") === "inactive") {
        throw new ApiError("Sélectionnez une assemblée de la région choisie.");
      }
      if (claim.exists) {
        return;
      }
      const timestamp = nowIso();
      transaction.create(claimRef, { email: input.email, request_id: requestRef.id, status: "pending" });
      transaction.create(requestRef, {
        first_name: input.firstName,
        last_name: input.lastName,
        birth_date: input.birthDate,
        email: input.email,
        phone: input.phone,
        role: input.role,
        region_id: input.regionId,
        assembly_id: input.assemblyId,
        status: "pending",
        requested_at: timestamp,
        reviewed_at: null,
        reviewed_by: null,
      });
    });
    return jsonNoStore({ status: "received" }, { status: 202 });
  } catch (error) {
    return jsonError(error);
  }
}
