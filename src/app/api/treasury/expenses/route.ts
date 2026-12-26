import { type NextRequest } from "next/server";
import { z } from "zod";
import { jsonError, requireRole, requireUser, ApiError, resolveAssemblyScope } from "@/lib/api-auth";
import { byAssembly, collectionDocuments, db, monthKey, nowIso } from "@/lib/db";
import { isAllowedReceiptUrl, jsonNoStore, MAX_AMOUNT_FCFA } from "@/lib/security";

export const dynamic = "force-dynamic";

const expenseSchema = z.object({
  expenseDate: z.iso.date(),
  scope: z.enum(["locale", "nationale"]),
  category: z.string().trim().min(1).max(100),
  label: z.string().trim().max(160).optional(),
  beneficiary: z.string().trim().min(1).max(160),
  amount: z.number().int().positive().max(MAX_AMOUNT_FCFA),
  receiptUrl: z.string().trim().max(2048).refine(isAllowedReceiptUrl, {
    message: "Le lien du justificatif doit pointer en HTTPS vers le stockage sécurisé des justificatifs.",
  }),
});

export async function GET(request: NextRequest) {
  try {
    const user = await requireUser(request);
    requireRole(user, ["admin", "regional_pastor", "treasurer", "pastor", "cac", "secretary"]);
    const assemblyId = await resolveAssemblyScope(request, user);
    const expenses = await collectionDocuments(
      byAssembly("expenses", assemblyId),
    );
    expenses.sort((a, b) =>
      b.expense_date.localeCompare(a.expense_date) || b.created_at.localeCompare(a.created_at),
    );
    return jsonNoStore({
      expenses: expenses.slice(0, 200).map((item) => ({
        id: item.id,
        expense_date: item.expense_date,
        scope: item.scope,
        category: item.category,
        label: item.label,
        beneficiary: item.beneficiary,
        amount: item.amount,
        status: item.status,
        validated_by: item.validated_by ?? null,
        receipt_url: item.receipt_url,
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
    const parsed = expenseSchema.safeParse(await request.json());
    if (!parsed.success) throw new ApiError("Vérifiez les champs et ajoutez la pièce justificative.");
    const input = parsed.data;
    if (input.category === "Autre" && !input.label?.trim()) {
      throw new ApiError("Le libellé est obligatoire pour la catégorie « Autre ».");
    }

    const expenseRef = db.collection("expenses").doc();
    const closureRef = db.collection("monthly_closures").doc(`${user.assembly_id}_${monthKey(input.expenseDate)}`);
    await db.runTransaction(async (transaction) => {
      const closure = await transaction.get(closureRef);
      if (closure.exists && closure.get("status") === "verrouillée") {
        throw new ApiError("Ce mois est clôturé et ne peut plus être modifié.", 409);
      }
      const createdAt = nowIso();
      transaction.create(expenseRef, {
        assembly_id: user.assembly_id,
        expense_date: input.expenseDate,
        scope: input.scope,
        category: input.category,
        label: input.label ?? null,
        beneficiary: input.beneficiary,
        amount: input.amount,
        receipt_url: input.receiptUrl,
        status: "soumise",
        created_by: user.firebase_uid,
        validated_by: null,
        second_validated_by: null,
        paid_by: null,
        status_reason: null,
        created_at: createdAt,
        updated_at: createdAt,
      });
      const audit = db.collection("audit_log").doc();
      transaction.create(audit, {
        actor_uid: user.firebase_uid,
        action: "soumission",
        entity_type: "dépense",
        entity_id: expenseRef.id,
        details: {
          expense_date: input.expenseDate,
          scope: input.scope,
          category: input.category,
          amount: input.amount,
        },
        created_at: createdAt,
      });
    });
    return jsonNoStore({
      expense: { id: expenseRef.id, status: "soumise", receipt_url: input.receiptUrl },
    }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
