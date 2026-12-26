import { type NextRequest } from "next/server";
import { z } from "zod";
import { ApiError, jsonError, requireRole, requireUser } from "@/lib/api-auth";
import { db, monthKey, nowIso } from "@/lib/db";
import { assertSafeDocId, jsonNoStore } from "@/lib/security";

export const dynamic = "force-dynamic";

const actionSchema = z.object({
  action: z.enum(["approve", "reject", "pay"]),
  reason: z.string().trim().max(500).optional(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireUser(request);
    if (!user.assembly_id) throw new ApiError("Aucune assemblée n’est associée à votre profil.", 403);
    const parsed = actionSchema.safeParse(await request.json());
    if (!parsed.success) throw new ApiError("Action de dépense invalide.");
    const { id: rawId } = await context.params;
    const id = assertSafeDocId(rawId, "Dépense");
    const { action, reason } = parsed.data;
    const expenseRef = db.collection("expenses").doc(id);
    const clientAssemblyId = user.assembly_id;
    let response: { status: string; validated_by: string | null } | null = null;

    await db.runTransaction(async (transaction) => {
      const expenseSnapshot = await transaction.get(expenseRef);
      if (!expenseSnapshot.exists || expenseSnapshot.get("assembly_id") !== clientAssemblyId) {
        throw new ApiError("Dépense introuvable.", 404);
      }
      const expense = expenseSnapshot.data()!;
      const closureRef = db.collection("monthly_closures")
        .doc(`${expense.assembly_id}_${monthKey(expense.expense_date)}`);
      const closure = await transaction.get(closureRef);
      if (closure.exists && closure.get("status") === "verrouillée") {
        throw new ApiError("Ce mois est clôturé et ne peut plus être modifié.", 409);
      }

      const update: Record<string, unknown> = { updated_at: nowIso() };
      if (action === "approve" || action === "reject") {
        requireRole(user, ["pastor", "cac"]);
        if (expense.created_by === user.firebase_uid) {
          throw new ApiError("La personne qui a saisi la dépense ne peut pas la valider.", 403);
        }
        if (expense.status !== "soumise") throw new ApiError("Cette dépense n’est plus en attente.", 409);
        if (action === "reject" && !reason) throw new ApiError("Le motif du rejet est obligatoire.");
        if (action === "approve" && Number(expense.amount) >= 50000 && !expense.validated_by) {
          update.validated_by = user.firebase_uid;
          update.status_reason = "Première validation";
        } else if (action === "approve" && Number(expense.amount) >= 50000 && expense.validated_by === user.firebase_uid) {
          throw new ApiError("La validation supplémentaire doit être effectuée par une autre personne habilitée.", 403);
        } else if (action === "approve") {
          update.status = "validée";
          update.validated_by = expense.validated_by ?? user.firebase_uid;
          if (Number(expense.amount) >= 50000) update.second_validated_by = user.firebase_uid;
        } else {
          update.status = "rejetée";
          update.status_reason = reason;
          update.validated_by = user.firebase_uid;
        }
      } else {
        requireRole(user, ["treasurer"]);
        if (expense.status !== "validée") throw new ApiError("Seule une dépense validée peut être payée.", 409);
        update.status = "payée";
        update.paid_by = user.firebase_uid;
      }

      transaction.update(expenseRef, update);
      const audit = db.collection("audit_log").doc();
      transaction.create(audit, {
        actor_uid: user.firebase_uid,
        action,
        entity_type: "dépense",
        entity_id: id,
        details: {
          previous_status: String(expense.status ?? ""),
          next_status: String(update.status ?? expense.status),
          amount: Number(expense.amount ?? 0),
          reason: reason ?? null,
        },
        created_at: String(update.updated_at),
      });
      response = {
        status: String(update.status ?? expense.status),
        validated_by: String(update.validated_by ?? expense.validated_by ?? "") || null,
      };
    });

    return jsonNoStore({ expense: response });
  } catch (error) {
    return jsonError(error);
  }
}
