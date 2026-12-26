import { type NextRequest } from "next/server";
import { z } from "zod";
import { ApiError, jsonError, requireRole, requireUser, resolveAssemblyScope } from "@/lib/api-auth";
import { db, nowIso } from "@/lib/db";
import { assertSafeDocId, jsonNoStore } from "@/lib/security";

export const dynamic = "force-dynamic";

const attendanceSchema = z.object({
  counts: z.array(
    z.object({
      category: z.enum(["Hommes", "Femmes", "Jeunes hommes", "Jeunes filles", "Enfants", "Dirigeants", "Visiteurs", "Décisionnaires"]),
      count: z.number().int().min(0).max(100000),
    }),
  ).min(1).max(8),
});

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireUser(request);
    requireRole(user, ["admin", "regional_pastor", "pastor", "treasurer", "movement_leader", "secretary"]);
    const assemblyId = await resolveAssemblyScope(request, user);
    const { id: rawId } = await context.params;
    const id = assertSafeDocId(rawId, "Culte");
    const service = await db.collection("worship_services").doc(id).get();
    if (!service.exists || service.get("assembly_id") !== assemblyId) {
      throw new ApiError("Culte introuvable.", 404);
    }
    const counts = await service.ref.collection("attendance_counts").get();
    return jsonNoStore({
      counts: counts.docs.map((count) => ({ category: count.id, count: count.get("count") })),
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireUser(request);
    requireRole(user, ["pastor", "secretary"]);
    if (!user.assembly_id) throw new ApiError("Aucune assemblée n’est associée à votre profil.", 403);
    const { id: rawId } = await context.params;
    const id = assertSafeDocId(rawId, "Culte");
    const parsed = attendanceSchema.safeParse(await request.json());
    if (!parsed.success) throw new ApiError("Les effectifs saisis sont invalides.");
    if (new Set(parsed.data.counts.map((item) => item.category)).size !== parsed.data.counts.length) {
      throw new ApiError("Une catégorie ne peut apparaître qu’une seule fois.");
    }
    const serviceRef = db.collection("worship_services").doc(id);
    await db.runTransaction(async (transaction) => {
      const service = await transaction.get(serviceRef);
      if (!service.exists || service.get("assembly_id") !== user.assembly_id) {
        throw new ApiError("Culte introuvable.", 404);
      }
      const updatedAt = nowIso();
      for (const item of parsed.data.counts) {
        transaction.set(serviceRef.collection("attendance_counts").doc(item.category), {
          count: item.count,
          updated_by: user.firebase_uid,
          updated_at: updatedAt,
        });
      }
      const audit = db.collection("audit_log").doc();
      transaction.create(audit, {
        actor_uid: user.firebase_uid,
        action: "mise à jour effectifs",
        entity_type: "culte",
        entity_id: id,
        details: { categories_count: parsed.data.counts.length },
        created_at: updatedAt,
      });
    });
    return jsonNoStore({ success: true });
  } catch (error) {
    return jsonError(error);
  }
}
