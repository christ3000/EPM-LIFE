import { getAuth, type UserRecord } from "firebase-admin/auth";
import { type NextRequest } from "next/server";
import { z } from "zod";
import { ApiError, jsonError, requireRole, requireUser } from "@/lib/api-auth";
import { collectionDocuments, db, nowIso } from "@/lib/db";
import { getAdminApp } from "@/lib/firebase-admin";
import { jsonNoStore, safeDocIdSchema } from "@/lib/security";

export const dynamic = "force-dynamic";

const assemblySchema = z.object({
  id: safeDocIdSchema.optional(),
  name: z.string().trim().min(2).max(120),
  countryCode: z.string().trim().regex(/^[A-Z]{2}$/).default("CI"),
  regionId: safeDocIdSchema,
  status: z.enum(["active", "inactive"]).default("active"),
});

export async function GET(request: NextRequest) {
  try {
    const admin = await requireUser(request);
    requireRole(admin, ["admin"]);
    const [profiles, assemblies, regions, pendingRequests] = await Promise.all([
      collectionDocuments(db.collection("users")),
      collectionDocuments(db.collection("assemblies")),
      collectionDocuments(db.collection("regions")),
      collectionDocuments(db.collection("registration_requests").where("status", "==", "pending")),
    ]);

    const authRecords = new Map<string, UserRecord>();
    let pageToken: string | undefined;
    do {
      const page = await getAuth(getAdminApp()).listUsers(1000, pageToken);
      for (const record of page.users) authRecords.set(record.uid, record);
      pageToken = page.pageToken;
    } while (pageToken);

    const assemblyNames = new Map(assemblies.map((assembly) => [assembly.id, String(assembly.name ?? "Assemblée")]));
    const regionNames = new Map(regions.map((region) => [region.id, String(region.name ?? "Région")]));
    const userCounts = new Map<string, number>();
    for (const profile of profiles) {
      if (typeof profile.assembly_id === "string" && profile.assembly_id) {
        userCounts.set(profile.assembly_id, (userCounts.get(profile.assembly_id) ?? 0) + 1);
      }
    }
    const assemblyDetails = assemblies.map((assembly) => ({
      id: assembly.id,
      name: String(assembly.name ?? "Assemblée sans nom"),
      country_code: String(assembly.country_code ?? "CI"),
      region_id: String(assembly.region_id ?? ""),
      region: regionNames.get(String(assembly.region_id ?? "")) ?? "Région inconnue",
      users_count: userCounts.get(assembly.id) ?? 0,
      status: String(assembly.status ?? "active"),
    })).sort((a, b) => a.name.localeCompare(b.name, "fr"));

    const userDetails = profiles.map((profile) => {
      const authRecord = authRecords.get(profile.id);
      return {
        id: profile.id,
        full_name: String(profile.full_name ?? profile.email ?? "Utilisateur"),
        email: String(profile.email ?? authRecord?.email ?? ""),
        role: String(profile.role ?? ""),
        assembly_id: String(profile.assembly_id ?? ""),
        assembly: assemblyNames.get(String(profile.assembly_id ?? "")) ?? "Assemblée inconnue",
        status: authRecord ? (authRecord.disabled ? "suspended" : "active") : "missing",
        last_sign_in_at: authRecord?.metadata?.lastSignInTime ?? null,
        phone: String(profile.phone ?? ""),
        birth_date: String(profile.birth_date ?? ""),
      };
    });

    const pending = pendingRequests.map((item) => ({
      id: item.id,
      full_name: `${String(item.first_name ?? "")} ${String(item.last_name ?? "")}`.trim(),
      email: String(item.email ?? ""),
      role: String(item.role ?? ""),
      assembly_id: String(item.assembly_id ?? ""),
      assembly: assemblyNames.get(String(item.assembly_id ?? "")) ?? "Assemblée inconnue",
      status: "pending",
      last_sign_in_at: null,
      phone: String(item.phone ?? ""),
      birth_date: String(item.birth_date ?? ""),
    }));

    return jsonNoStore({
      users: [...userDetails, ...pending].sort((a, b) => a.full_name.localeCompare(b.full_name, "fr")),
      assemblies: assemblyDetails,
      regions: regions.map((region) => ({ id: region.id, name: String(region.name ?? "Région") }))
        .sort((a, b) => a.name.localeCompare(b.name, "fr")),
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const admin = await requireUser(request);
    requireRole(admin, ["admin"]);
    const parsed = assemblySchema.safeParse(await request.json());
    if (!parsed.success) throw new ApiError("Vérifiez le nom, le pays, la région et le statut de l’assemblée.");
    const { name, countryCode, regionId, status } = parsed.data;
    const regionRef = db.collection("regions").doc(regionId);
    const region = await regionRef.get();
    if (!region.exists) throw new ApiError("La région sélectionnée n’existe pas.", 404);

    const siblings = await db.collection("assemblies").where("region_id", "==", regionId).get();
    if (siblings.docs.some((document) => String(document.get("name")).toLocaleLowerCase("fr") === name.toLocaleLowerCase("fr"))) {
      throw new ApiError("Une assemblée de ce nom existe déjà dans cette région.", 409);
    }

    const assemblyRef = db.collection("assemblies").doc();
    const createdAt = nowIso();
    await db.runTransaction(async (transaction) => {
      transaction.create(assemblyRef, {
        name,
        country_code: countryCode,
        region_id: regionId,
        status,
        created_at: createdAt,
        updated_at: createdAt,
      });
      transaction.create(db.collection("audit_log").doc(), {
        actor_uid: admin.firebase_uid,
        action: "création",
        entity_type: "assemblée",
        entity_id: assemblyRef.id,
        details: { name, country_code: countryCode, region_id: regionId, status },
        created_at: createdAt,
      });
    });

    return jsonNoStore({
      assembly: { id: assemblyRef.id, name, country_code: countryCode, region_id: regionId, region: String(region.get("name")), users_count: 0, status },
    }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const admin = await requireUser(request);
    requireRole(admin, ["admin"]);
    const parsed = assemblySchema.extend({ id: safeDocIdSchema }).safeParse(await request.json());
    if (!parsed.success) throw new ApiError("Vérifiez le nom, le pays, la région et le statut de l’assemblée.");
    const { id, name, countryCode, regionId, status } = parsed.data;
    const assemblyRef = db.collection("assemblies").doc(id);
    const regionRef = db.collection("regions").doc(regionId);
    const [assembly, region] = await Promise.all([assemblyRef.get(), regionRef.get()]);
    if (!assembly.exists) throw new ApiError("Assemblée introuvable.", 404);
    if (!region.exists) throw new ApiError("La région sélectionnée n’existe pas.", 404);

    const siblings = await db.collection("assemblies").where("region_id", "==", regionId).get();
    if (siblings.docs.some((document) => document.id !== id && String(document.get("name")).toLocaleLowerCase("fr") === name.toLocaleLowerCase("fr"))) {
      throw new ApiError("Une assemblée de ce nom existe déjà dans cette région.", 409);
    }

    const updatedAt = nowIso();
    await db.runTransaction(async (transaction) => {
      transaction.update(assemblyRef, { name, country_code: countryCode, region_id: regionId, status, updated_at: updatedAt });
      transaction.create(db.collection("audit_log").doc(), {
        actor_uid: admin.firebase_uid,
        action: "modification",
        entity_type: "assemblée",
        entity_id: id,
        details: { name, country_code: countryCode, region_id: regionId, status },
        created_at: updatedAt,
      });
    });

    return jsonNoStore({
      assembly: {
        id,
        name,
        country_code: countryCode,
        region_id: regionId,
        region: String(region.get("name")),
        users_count: Number(assembly.get("users_count") ?? 0),
        status,
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
