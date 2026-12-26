import { randomUUID } from "node:crypto";
import { type NextRequest } from "next/server";
import { z } from "zod";
import { jsonError, requireRole, requireUser, ApiError, resolveAssemblyScope } from "@/lib/api-auth";
import { byAssembly, collectionDocuments, db, monthKey, nowIso } from "@/lib/db";
import { jsonNoStore, MAX_AMOUNT_FCFA, safeDocIdSchema } from "@/lib/security";

export const dynamic = "force-dynamic";

const entryFieldsSchema = z.object({
  entryDate: z.iso.date(),
  category: z.enum([
    "Offrandes",
    "Dîmes",
    "Contributions à l’Évangéliste",
    "Sainte-Cène",
    "Spécial",
    "Quêtes des dimanches",
    "Enveloppes des contributions",
    "Offrandes d’évangélisation",
    "Quêtes du mercredi",
    "Quêtes du vendredi",
  ]),
  origin: z.string().trim().min(1).max(120).default("Culte"),
  amount: z.number().int().positive().max(MAX_AMOUNT_FCFA),
  paymentMethod: z.enum(["Espèces", "Virement", "Mobile Money"]),
  serviceId: safeDocIdSchema.optional(),
  notes: z.string().trim().max(500).optional(),
});

function validateEntryWeekday(
  entry: Pick<z.infer<typeof entryFieldsSchema>, "entryDate" | "category">,
  context: z.RefinementCtx,
) {
  const expectedDay: Record<string, number> = {
    "Quêtes des dimanches": 0,
    "Quêtes du mercredi": 3,
    "Quêtes du vendredi": 5,
  };
  if (entry.category in expectedDay && new Date(`${entry.entryDate}T12:00:00`).getDay() !== expectedDay[entry.category]) {
    context.addIssue({
      code: "custom",
      message: "La date ne correspond pas au jour de quête sélectionné.",
      path: ["entryDate"],
    });
  }
}

const entrySchema = entryFieldsSchema.superRefine(validateEntryWeekday);
const entryUpdateSchema = entryFieldsSchema.extend({
  entryId: safeDocIdSchema,
}).superRefine(validateEntryWeekday);

function entryDestination(
  category: z.infer<typeof entryFieldsSchema>["category"],
  entryDate: string,
  serviceType: string | null,
) {
  const isSunday = category === "Quêtes des dimanches" || (serviceType
    ? ["Culte d’ensemble", "Culte des jeunes", "Culte des parents"].includes(serviceType)
    : new Date(`${entryDate}T12:00:00`).getDay() === 0);
  return (category === "Dîmes" || category === "Quêtes des dimanches" || (category === "Offrandes" && isSunday))
    ? "Trésorerie générale"
    : ["Contributions à l’Évangéliste", "Enveloppes des contributions", "Offrandes d’évangélisation", "Spécial"].includes(category)
      ? "À préciser"
      : "Caisse locale";
}

export async function GET(request: NextRequest) {
  try {
    const user = await requireUser(request);
    requireRole(user, ["admin", "regional_pastor", "treasurer", "pastor", "cac", "secretary"]);
    const assemblyId = await resolveAssemblyScope(request, user);
    const entries = await collectionDocuments(
      byAssembly("treasury_entries", assemblyId),
    );
    entries.sort((a, b) =>
      b.entry_date.localeCompare(a.entry_date) || b.created_at.localeCompare(a.created_at),
    );
    return jsonNoStore({
      entries: entries.slice(0, 200).map((item) => ({
        id: item.id,
        entry_date: item.entry_date,
        category: item.category,
        origin: item.origin,
        payment_method: item.payment_method,
        amount: item.amount,
        destination: item.destination,
        reference: item.reference,
        notes: item.notes,
      })),
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await requireUser(request);
    requireRole(user, ["treasurer", "pastor"]);
    if (!user.assembly_id) throw new ApiError("Aucune assemblée n’est associée à votre profil.", 403);
    const parsed = entrySchema.safeParse(await request.json());
    if (!parsed.success) throw new ApiError("Vérifiez les champs de la dîme ou de l’offrande.");
    const input = parsed.data;
    const reference = `REC-${input.entryDate.replaceAll("-", "")}-${randomUUID().slice(0, 8).toUpperCase()}`;
    const entryRef = db.collection("treasury_entries").doc();
    const closureRef = db.collection("monthly_closures").doc(`${user.assembly_id}_${monthKey(input.entryDate)}`);
    const serviceRef = input.serviceId ? db.collection("worship_services").doc(input.serviceId) : null;
    let resultDestination = "";
    await db.runTransaction(async (transaction) => {
      const [closure, service] = await Promise.all([
        transaction.get(closureRef),
        serviceRef ? transaction.get(serviceRef) : Promise.resolve(null),
      ]);
      if (closure.exists && closure.get("status") === "verrouillée") {
        throw new ApiError("Ce mois est clôturé et ne peut plus être modifié.", 409);
      }
      let serviceType: string | null = null;
      if (serviceRef) {
        if (!service?.exists || service.get("assembly_id") !== user.assembly_id) {
          throw new ApiError("Le culte sélectionné est introuvable.", 404);
        }
        serviceType = service.get("service_type");
      }
      const destination = entryDestination(input.category, input.entryDate, serviceType);
      resultDestination = destination;
      const createdAt = nowIso();
      transaction.create(entryRef, {
        assembly_id: user.assembly_id,
        service_id: input.serviceId ?? null,
        entry_date: input.entryDate,
        category: input.category,
        origin: input.origin,
        amount: input.amount,
        payment_method: input.paymentMethod,
        destination,
        reference,
        notes: input.notes ?? null,
        created_by: user.firebase_uid,
        created_at: createdAt,
      });
      const audit = db.collection("audit_log").doc();
      transaction.create(audit, {
        actor_uid: user.firebase_uid,
        action: "création",
        entity_type: "dîme et offrande",
        entity_id: entryRef.id,
        details: {
          entry_date: input.entryDate,
          category: input.category,
          amount: input.amount,
          payment_method: input.paymentMethod,
        },
        created_at: createdAt,
      });
    });
    return jsonNoStore({ entry: { id: entryRef.id, reference, destination: resultDestination } }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const user = await requireUser(request);
    requireRole(user, ["treasurer", "pastor"]);
    if (!user.assembly_id) throw new ApiError("Aucune assemblée n’est associée à votre profil.", 403);
    const parsed = entryUpdateSchema.safeParse(await request.json());
    if (!parsed.success) throw new ApiError("Vérifiez les champs de la dîme ou de l’offrande.");
    const { entryId, ...input } = parsed.data;
    const entryRef = db.collection("treasury_entries").doc(entryId);
    let resultDestination = "";
    let reference = "";

    await db.runTransaction(async (transaction) => {
      const current = await transaction.get(entryRef);
      if (!current.exists || current.get("assembly_id") !== user.assembly_id) {
        throw new ApiError("Écriture introuvable.", 404);
      }

      const currentDate = String(current.get("entry_date") ?? "");
      const closureIds = [...new Set([currentDate, input.entryDate]
        .map((date) => `${user.assembly_id}_${monthKey(date)}`))];
      const closures = await Promise.all(closureIds.map((id) =>
        transaction.get(db.collection("monthly_closures").doc(id)),
      ));
      if (closures.some((closure) => closure.exists && closure.get("status") === "verrouillée")) {
        throw new ApiError("Un mois concerné est clôturé et ne peut plus être modifié.", 409);
      }

      const serviceId = input.serviceId ?? (String(current.get("service_id") ?? "") || undefined);
      const serviceRef = serviceId ? db.collection("worship_services").doc(serviceId) : null;
      const service = serviceRef ? await transaction.get(serviceRef) : null;
      if (serviceRef && (!service?.exists || service.get("assembly_id") !== user.assembly_id)) {
        throw new ApiError("Le culte associé est introuvable.", 404);
      }
      const destination = entryDestination(input.category, input.entryDate, service?.get("service_type") ?? null);
      const updatedAt = nowIso();
      transaction.update(entryRef, {
        service_id: serviceId ?? null,
        entry_date: input.entryDate,
        category: input.category,
        origin: input.origin,
        amount: input.amount,
        payment_method: input.paymentMethod,
        destination,
        notes: input.notes ?? current.get("notes") ?? null,
        updated_by: user.firebase_uid,
        updated_at: updatedAt,
      });
      transaction.create(db.collection("audit_log").doc(), {
        actor_uid: user.firebase_uid,
        action: "modification",
        entity_type: "dîme et offrande",
        entity_id: entryId,
        details: {
          previous_date: currentDate,
          previous_category: String(current.get("category") ?? ""),
          previous_amount: Number(current.get("amount") ?? 0),
          entry_date: input.entryDate,
          category: input.category,
          amount: input.amount,
        },
        created_at: updatedAt,
      });
      resultDestination = destination;
      reference = String(current.get("reference") ?? "");
    });

    return jsonNoStore({ entry: { id: entryId, reference, destination: resultDestination } });
  } catch (error) {
    return jsonError(error);
  }
}
