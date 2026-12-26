import { createHash } from "node:crypto";
import { type NextRequest } from "next/server";
import { z } from "zod";
import { ApiError, jsonError, requireRole, requireUser, resolveAssemblyScope } from "@/lib/api-auth";
import { byAssembly, db, nowIso } from "@/lib/db";
import { assertSafeDocId, jsonNoStore, MAX_AMOUNT_FCFA } from "@/lib/security";

export const dynamic = "force-dynamic";

const serviceSchema = z.object({
  serviceDate: z.iso.date(),
  serviceType: z.enum(["Culte d’ensemble", "Culte des jeunes", "Culte des parents", "Mercredi soir", "Vendredi soir", "Veillée de prière", "Enseignement", "Réunion de prière", "Sainte-Cène", "Spécial"]),
  designation: z.string().trim().min(1).max(120),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
  directionLeader: z.string().trim().max(120).optional(),
  adorationLeader: z.string().trim().max(120).optional(),
  adorationReferences: z.string().trim().max(500).optional(),
  adorationContent: z.string().trim().max(2000).optional(),
  preacher: z.string().trim().max(120).optional(),
  sermonReferences: z.string().trim().max(500).optional(),
  sermonPoints: z.array(z.string().trim().max(500)).max(3),
  announcements: z.string().trim().max(2000).optional(),
  openingPrayerLeader: z.string().trim().max(120).optional(),
  teachingLeader: z.string().trim().max(120).optional(),
  teachingContent: z.string().trim().max(2000).optional(),
  prayerLeader: z.string().trim().max(120).optional(),
  prayerTopics: z.array(z.string().trim().max(500)).max(10),
  offeringAmount: z.number().int().min(0).max(MAX_AMOUNT_FCFA).optional(),
});

export async function GET(request: NextRequest) {
  try {
    const user = await requireUser(request);
    requireRole(user, ["admin", "regional_pastor", "pastor", "treasurer", "movement_leader", "secretary"]);
    const assemblyId = await resolveAssemblyScope(request, user);
    const snapshot = await byAssembly("worship_services", assemblyId).get();
    const services = await Promise.all(snapshot.docs.map(async (service) => {
      const data = service.data();
      const attendance = await service.ref.collection("attendance_counts").get();
      const counts = new Map(attendance.docs.map((item) => [item.id, Number(item.get("count") ?? 0)]));
      const isYouthService = data.service_type === "Culte des jeunes";
      const visitors = counts.get("Visiteurs") ?? counts.get("Autres") ?? 0;
      const count = isYouthService
        ? (counts.get("Jeunes hommes") ?? 0) + (counts.get("Jeunes filles") ?? 0) + (counts.get("Enfants") ?? 0) + visitors
        : (counts.get("Hommes") ?? 0) + (counts.get("Femmes") ?? 0) + (counts.get("Enfants") ?? 0) + visitors;
      return {
        id: service.id,
        service_date: data.service_date,
        service_type: data.service_type,
        designation: data.designation ?? data.service_type,
        start_time: data.start_time ?? null,
        end_time: data.end_time ?? null,
        direction_leader: data.direction_leader ?? null,
        adoration_leader: data.adoration_leader ?? null,
        adoration_references: data.adoration_references ?? null,
        adoration_content: data.adoration_content ?? null,
        preacher: data.preacher ?? null,
        sermon_references: data.sermon_references ?? null,
        sermon_points: data.sermon_points ?? [],
        announcements: data.announcements ?? null,
        opening_prayer_leader: data.opening_prayer_leader ?? null,
        teaching_leader: data.teaching_leader ?? null,
        teaching_content: data.teaching_content ?? null,
        prayer_leader: data.prayer_leader ?? null,
        prayer_topics: data.prayer_topics ?? [],
        offering_amount: data.offering_amount ?? null,
        attendance: count,
      };
    }));
    services.sort((a, b) => b.service_date.localeCompare(a.service_date));
    return jsonNoStore({ services: services.slice(0, 100) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireUser(request);
    requireRole(user, ["pastor", "secretary"]);
    if (!user.assembly_id) throw new ApiError("Aucune assemblée n’est associée à votre profil.", 403);
    const parsed = serviceSchema.safeParse(await request.json());
    if (!parsed.success) throw new ApiError("Vérifiez la date et le type de culte.");
    const input = parsed.data;
    const key = createHash("sha256")
      .update(`${user.assembly_id}|${input.serviceDate}|${input.serviceType}`)
      .digest("hex");
    const ref = db.collection("worship_services").doc(key);
    await db.runTransaction(async (transaction) => {
      const existing = await transaction.get(ref);
      if (existing.exists) throw new ApiError("Un culte de ce type est déjà programmé à cette date.", 409);
      const createdAt = nowIso();
      transaction.create(ref, {
        assembly_id: user.assembly_id,
        service_date: input.serviceDate,
        service_type: input.serviceType,
        designation: input.designation,
        start_time: input.startTime,
        end_time: input.endTime,
        direction_leader: input.directionLeader ?? null,
        adoration_leader: input.adorationLeader ?? null,
        adoration_references: input.adorationReferences ?? null,
        adoration_content: input.adorationContent ?? null,
        preacher: input.preacher || null,
        sermon_references: input.sermonReferences ?? null,
        sermon_points: input.sermonPoints,
        announcements: input.announcements ?? null,
        opening_prayer_leader: input.openingPrayerLeader ?? null,
        teaching_leader: input.teachingLeader ?? null,
        teaching_content: input.teachingContent ?? null,
        prayer_leader: input.prayerLeader ?? null,
        prayer_topics: input.prayerTopics,
        offering_amount: input.offeringAmount ?? null,
        created_by: user.firebase_uid,
        created_at: createdAt,
      });
      const audit = db.collection("audit_log").doc();
      transaction.create(audit, {
        actor_uid: user.firebase_uid,
        action: "programmation",
        entity_type: "culte",
        entity_id: ref.id,
        details: { service_date: input.serviceDate, service_type: input.serviceType },
        created_at: createdAt,
      });
    });
    return jsonNoStore({
      service: {
        id: ref.id,
        service_date: input.serviceDate,
        service_type: input.serviceType,
        designation: input.designation,
        start_time: input.startTime,
        end_time: input.endTime,
        preacher: input.preacher ?? null,
      },
    }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const user = await requireUser(request);
    requireRole(user, ["pastor", "secretary"]);
    if (!user.assembly_id) throw new ApiError("Aucune assemblée n’est associée à votre profil.", 403);
    const parsed = serviceSchema.safeParse(await request.json());
    if (!parsed.success) throw new ApiError("Vérifiez les informations de la fiche du culte.");
    const input = parsed.data;
    const id = assertSafeDocId(request.nextUrl.searchParams.get("id"), "Culte");
    const serviceRef = db.collection("worship_services").doc(id);
    const timestamp = nowIso();
    await db.runTransaction(async (transaction) => {
      const current = await transaction.get(serviceRef);
      if (!current.exists || current.get("assembly_id") !== user.assembly_id) {
        throw new ApiError("Culte introuvable.", 404);
      }
      transaction.update(serviceRef, {
        service_date: input.serviceDate,
        service_type: input.serviceType,
        designation: input.designation,
        start_time: input.startTime,
        end_time: input.endTime,
        direction_leader: input.directionLeader ?? null,
        adoration_leader: input.adorationLeader ?? null,
        adoration_references: input.adorationReferences ?? null,
        adoration_content: input.adorationContent ?? null,
        preacher: input.preacher ?? null,
        sermon_references: input.sermonReferences ?? null,
        sermon_points: input.sermonPoints,
        announcements: input.announcements ?? null,
        opening_prayer_leader: input.openingPrayerLeader ?? null,
        teaching_leader: input.teachingLeader ?? null,
        teaching_content: input.teachingContent ?? null,
        prayer_leader: input.prayerLeader ?? null,
        prayer_topics: input.prayerTopics,
        offering_amount: input.offeringAmount ?? null,
        updated_at: timestamp,
      });
      transaction.create(db.collection("audit_log").doc(), {
        actor_uid: user.firebase_uid,
        action: "modification de la fiche",
        entity_type: "culte",
        entity_id: id,
        details: { service_date: input.serviceDate, service_type: input.serviceType },
        created_at: timestamp,
      });
    });
    return jsonNoStore({ success: true });
  } catch (error) {
    return jsonError(error);
  }
}
