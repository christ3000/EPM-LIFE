import { createHash, randomBytes } from "node:crypto";
import { type NextRequest } from "next/server";
import { z } from "zod";
import { ApiError, jsonError, requireRole, requireUser } from "@/lib/api-auth";
import { collectionDocuments, db, nowIso } from "@/lib/db";
import { createApprovedFirebaseUser, deleteFirebaseUser } from "@/lib/firebase-admin";
import { jsonNoStore, safeDocIdSchema } from "@/lib/security";

export const dynamic = "force-dynamic";

const reviewSchema = z.object({
  requestId: safeDocIdSchema,
  decision: z.enum(["approve", "reject"]),
});

export async function GET(request: NextRequest) {
  try {
    const user = await requireUser(request);
    requireRole(user, ["admin"]);
    const pending = await collectionDocuments(
      db.collection("registration_requests").where("status", "==", "pending"),
    );
    pending.sort((a, b) => a.requested_at.localeCompare(b.requested_at));
    const [regions, assemblies] = await Promise.all([
      collectionDocuments(db.collection("regions")),
      collectionDocuments(db.collection("assemblies")),
    ]);
    const regionNames = new Map(regions.map((region) => [region.id, region.name]));
    const assemblyNames = new Map(assemblies.map((assembly) => [assembly.id, assembly.name]));
    return jsonNoStore({
      requests: pending.map((item) => ({
        id: item.id,
        first_name: item.first_name,
        last_name: item.last_name,
        birth_date: item.birth_date,
        email: item.email,
        phone: item.phone,
        role: item.role,
        status: item.status,
        requested_at: item.requested_at,
        region: regionNames.get(item.region_id) ?? "Région inconnue",
        assembly: assemblyNames.get(item.assembly_id) ?? "Assemblée inconnue",
      })),
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: NextRequest) {
  let createdUid: string | null = null;
  let processingRequestId: string | null = null;
  try {
    const admin = await requireUser(request);
    requireRole(admin, ["admin"]);
    const parsed = reviewSchema.safeParse(await request.json());
    if (!parsed.success) throw new ApiError("Décision de validation invalide.");

    const requestRef = db.collection("registration_requests").doc(parsed.data.requestId);
    const timestamp = nowIso();
    let registration: Record<string, unknown> | null = null;
    await db.runTransaction(async (transaction) => {
      const current = await transaction.get(requestRef);
      if (!current.exists || current.get("status") !== "pending") {
        throw new ApiError("Cette demande n’est plus en attente.", 409);
      }
      const data = current.data()!;
      const claimId = createHash("sha256").update(String(data.email)).digest("hex");
      const claimRef = db.collection("email_claims").doc(claimId);
      const claim = await transaction.get(claimRef);
      registration = { id: current.id, ...data, claim_id: claimId };

      if (parsed.data.decision === "reject") {
        transaction.update(requestRef, {
          status: "rejected",
          reviewed_at: timestamp,
          reviewed_by: admin.firebase_uid,
        });
        if (claim.exists) transaction.delete(claimRef);
        const audit = db.collection("audit_log").doc();
        transaction.create(audit, {
          actor_uid: admin.firebase_uid,
          action: "refus",
          entity_type: "inscription",
          entity_id: current.id,
          details: {},
          created_at: timestamp,
        });
      } else {
        const assembly = await transaction.get(db.collection("assemblies").doc(String(data.assembly_id)));
        if (!assembly.exists
          || assembly.get("status") === "inactive"
          || assembly.get("region_id") !== data.region_id) {
          throw new ApiError("L’assemblée de cette demande est suspendue ou n’appartient plus à la région sélectionnée.", 409);
        }
        transaction.update(requestRef, { status: "processing", reviewed_by: admin.firebase_uid });
        processingRequestId = current.id;
      }
    });

    if (parsed.data.decision === "reject") return jsonNoStore({ status: "rejected" });
    const data = registration!;
    const initialPassword = randomBytes(18).toString("base64url");
    const credentialSuffix = randomBytes(4).toString("hex");
    const nameSlug = `${String(data.first_name)}.${String(data.last_name)}`
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ".")
      .replace(/^\.+|\.+$/g, "")
      .slice(0, 32)
      .replace(/\.$/, "");
    const identifier = `EPM-${randomBytes(5).toString("hex").toUpperCase()}`;
    const username = `${nameSlug || "membre"}.${credentialSuffix}`;
    const account = await createApprovedFirebaseUser(
      String(data.email),
      initialPassword,
      `${data.first_name} ${data.last_name}`,
    );
    createdUid = account.uid;
    const userRef = db.collection("users").doc(account.uid);
    const requestClaimRef = db.collection("email_claims").doc(String(data.claim_id));
    const identifierClaimRef = db.collection("login_credentials").doc(`identifier_${identifier}`);
    const usernameClaimRef = db.collection("login_credentials").doc(`username_${username}`);

    await db.runTransaction(async (transaction) => {
      const [current, existingProfile, assembly, identifierClaim, usernameClaim] = await Promise.all([
        transaction.get(requestRef),
        transaction.get(userRef),
        transaction.get(db.collection("assemblies").doc(String(data.assembly_id))),
        transaction.get(identifierClaimRef),
        transaction.get(usernameClaimRef),
      ]);
      if (!current.exists || current.get("status") !== "processing") {
        throw new ApiError("La demande a changé d’état pendant la validation.", 409);
      }
      if (existingProfile.exists) throw new ApiError("Un profil existe déjà pour ce compte.", 409);
      if (identifierClaim.exists || usernameClaim.exists) {
        throw new ApiError("Les identifiants générés sont déjà utilisés. Réessayez la validation.", 409);
      }
      if (!assembly.exists
        || assembly.get("status") === "inactive"
        || assembly.get("region_id") !== data.region_id) {
        throw new ApiError("L’assemblée de cette demande est suspendue ou n’appartient plus à la région sélectionnée.", 409);
      }
      const reviewedAt = nowIso();
      transaction.create(userRef, {
        full_name: `${data.first_name} ${data.last_name}`,
        first_name: data.first_name,
        last_name: data.last_name,
        birth_date: data.birth_date,
        email: data.email,
        phone: data.phone,
        role: data.role,
        assembly_id: data.assembly_id,
        region_id: data.region_id,
        login_identifier: identifier,
        username,
        must_change_credentials: true,
        created_at: reviewedAt,
      });
      transaction.create(identifierClaimRef, { firebase_uid: account.uid, type: "identifier" });
      transaction.create(usernameClaimRef, { firebase_uid: account.uid, type: "username" });
      transaction.update(requestRef, {
        status: "approved",
        reviewed_at: reviewedAt,
        reviewed_by: admin.firebase_uid,
      });
      transaction.set(requestClaimRef, { email: data.email, request_id: requestRef.id, status: "approved" });
      const audit = db.collection("audit_log").doc();
      transaction.create(audit, {
        actor_uid: admin.firebase_uid,
        action: "approbation",
        entity_type: "inscription",
        entity_id: requestRef.id,
        details: { user_uid: account.uid },
        created_at: reviewedAt,
      });
    });
    return jsonNoStore({
      status: "approved",
      credentials: { identifier, username, initialPassword },
    });
  } catch (error) {
    if (createdUid) {
      try {
        await deleteFirebaseUser(createdUid);
      } catch (cleanupError) {
        console.error("Impossible de supprimer le compte Firebase après échec d’approbation:", cleanupError);
      }
    }
    if (processingRequestId) {
      try {
        await db.collection("registration_requests").doc(processingRequestId)
          .update({ status: "pending", reviewed_by: null });
      } catch (resetError) {
        console.error("Impossible de rétablir la demande d’inscription:", resetError);
      }
    }
    if (typeof error === "object" && error !== null && "code" in error && error.code === "auth/email-already-exists") {
      return Response.json({ error: "Cette adresse e-mail est déjà associée à un compte Firebase." }, { status: 409 });
    }
    return jsonError(error);
  }
}
