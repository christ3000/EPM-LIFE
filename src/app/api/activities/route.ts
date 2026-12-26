import { type NextRequest } from "next/server";
import { z } from "zod";
import { ApiError, jsonError, requireRole, requireUser, resolveAssemblyScope } from "@/lib/api-auth";
import { byAssembly, db, nowIso } from "@/lib/db";
import { jsonNoStore } from "@/lib/security";

export const dynamic = "force-dynamic";

const activitySchema = z.object({
  date: z.iso.date(),
  title: z.string().trim().min(2).max(120),
  type: z.enum(["Veillée", "Évangélisation", "Culte", "Réunion", "Formation", "Jeunesse", "Autre"]),
  color: z.enum(["blue", "red", "green", "gold", "purple"]),
  startTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  details: z.string().trim().max(1000).optional(),
});

export async function GET(request: NextRequest) {
  try {
    const user = await requireUser(request);
    requireRole(user, ["admin", "regional_pastor", "pastor", "treasurer", "movement_leader", "secretary"]);
    const assemblyId = await resolveAssemblyScope(request, user);
    const snapshot = await byAssembly("assembly_activities", assemblyId).get();
    const events = snapshot.docs.map((document) => {
      const data = document.data();
      return {
        id: document.id,
        date: data.event_date,
        title: data.title,
        type: data.event_type,
        color: data.color,
        startTime: data.start_time ?? null,
        details: data.details ?? "",
      };
    }).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 1000);
    return jsonNoStore({ events });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireUser(request);
    requireRole(user, ["pastor", "secretary"]);
    if (!user.assembly_id) throw new ApiError("Aucune assemblée n’est associée à votre profil.", 403);
    const parsed = activitySchema.safeParse(await request.json());
    if (!parsed.success) throw new ApiError("Vérifiez le titre, la date et le type de l’activité.");
    const input = parsed.data;
    const createdAt = nowIso();
    const eventRef = db.collection("assembly_activities").doc();
    await db.runTransaction(async (transaction) => {
      transaction.create(eventRef, {
        assembly_id: user.assembly_id,
        event_date: input.date,
        title: input.title,
        event_type: input.type,
        color: input.color,
        start_time: input.startTime ?? null,
        details: input.details ?? "",
        created_by: user.firebase_uid,
        created_at: createdAt,
      });
      transaction.create(db.collection("audit_log").doc(), {
        actor_uid: user.firebase_uid,
        action: "création activité",
        entity_type: "activité",
        entity_id: eventRef.id,
        details: { title: input.title, event_date: input.date },
        created_at: createdAt,
      });
    });
    return jsonNoStore({
      event: { id: eventRef.id, ...input },
    }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
