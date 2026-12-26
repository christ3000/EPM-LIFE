import { type NextRequest } from "next/server";
import { z } from "zod";
import { ApiError, jsonError, requireRole, requireUser, resolveAssemblyScope } from "@/lib/api-auth";
import { byAssembly, collectionDocuments, db, monthKey, nowIso } from "@/lib/db";
import { jsonNoStore } from "@/lib/security";

export const dynamic = "force-dynamic";

const closureSchema = z.object({
  month: z.iso.date(),
  action: z.enum(["prepare", "approve_treasurer", "approve_pastor", "transfer", "receive", "lock"]),
  transferMethod: z.enum(["Espèces", "Virement", "Mobile Money"]).optional(),
  transferReference: z.string().trim().min(3).max(160).optional(),
});

const nextStatus = {
  prepare: "préparée",
  approve_treasurer: "validée_trésorière",
  approve_pastor: "validée_pasteur",
  transfer: "transférée",
  receive: "reçue",
  lock: "verrouillée",
} as const;

type ClosureRecord = {
  id: string;
  assembly_id: string;
  month: string;
  total_revenue: number;
  total_expenses: number;
  general_treasury_amount: number;
  status: string;
  transfer_method: string | null;
  transfer_reference: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
};

export async function GET(request: NextRequest) {
  try {
    const user = await requireUser(request);
    requireRole(user, ["admin", "regional_pastor", "treasurer", "pastor", "cac", "secretary"]);
    const assemblyId = await resolveAssemblyScope(request, user);
    const closures = await collectionDocuments(byAssembly("monthly_closures", assemblyId));
    closures.sort((a, b) => b.month.localeCompare(a.month));
    return jsonNoStore({
      closures: closures.slice(0, 24).map((item) => ({
        id: item.id,
        month: item.month,
        total_revenue: item.total_revenue,
        total_expenses: item.total_expenses,
        general_treasury_amount: item.general_treasury_amount,
        status: item.status,
        transfer_method: item.transfer_method ?? null,
        transfer_reference: item.transfer_reference ?? null,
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
    const parsed = closureSchema.safeParse(await request.json());
    if (!parsed.success) throw new ApiError("La demande de clôture est invalide.");
    const input = parsed.data;
    const assemblyId = user.assembly_id;
    const normalizedMonth = `${monthKey(input.month)}-01`;
    const closureRef = db.collection("monthly_closures").doc(`${assemblyId}_${monthKey(input.month)}`);
    let response: ClosureRecord | null = null;

    await db.runTransaction(async (transaction) => {
      const current = await transaction.get(closureRef);
      let closure: ClosureRecord | null = current.exists
        ? { id: current.id, ...(current.data() as Omit<ClosureRecord, "id">) }
        : null;
      const timestamp = nowIso();

      if (input.action === "prepare") {
        requireRole(user, ["treasurer"]);
        if (!closure) {
          const [entries, expenses] = await Promise.all([
            transaction.get(byAssembly("treasury_entries", assemblyId)),
            transaction.get(byAssembly("expenses", assemblyId)),
          ]);
          const monthEntries = entries.docs.map((doc) => doc.data())
            .filter((entry) => monthKey(entry.entry_date) === monthKey(input.month));
          const monthExpenses = expenses.docs.map((doc) => doc.data())
            .filter((expense) => monthKey(expense.expense_date) === monthKey(input.month) && expense.status === "payée");
          const totalRevenue = monthEntries.reduce((sum, entry) => sum + Number(entry.amount), 0);
          const totalExpenses = monthExpenses.reduce((sum, expense) => sum + Number(expense.amount), 0);
          const transfer = monthEntries
            .filter((entry) => entry.destination === "Trésorerie générale")
            .reduce((sum, entry) => sum + Number(entry.amount), 0);
          closure = {
            id: closureRef.id,
            assembly_id: assemblyId,
            month: normalizedMonth,
            total_revenue: totalRevenue,
            total_expenses: totalExpenses,
            general_treasury_amount: transfer,
            status: "préparée",
            transfer_method: null,
            transfer_reference: null,
            created_by: user.firebase_uid,
            created_at: timestamp,
            updated_at: timestamp,
          };
          transaction.create(closureRef, { ...closure });
        }
      } else {
        if (!closure) throw new ApiError("Préparez d’abord la clôture du mois.", 409);
        if (closure.status === "verrouillée") throw new ApiError("Ce mois est déjà verrouillé.", 409);
        const requiredStatus = {
          approve_treasurer: "préparée",
          approve_pastor: "validée_trésorière",
          transfer: "validée_pasteur",
          receive: "transférée",
          lock: "reçue",
        } as const;
        if (closure.status !== requiredStatus[input.action as keyof typeof requiredStatus]) {
          throw new ApiError("Cette étape ne peut pas être effectuée dans l’état actuel de la clôture.", 409);
        }
        if (input.action === "approve_treasurer") requireRole(user, ["treasurer"]);
        if (input.action === "approve_pastor") requireRole(user, ["pastor"]);
        if (input.action === "transfer") {
          requireRole(user, ["treasurer"]);
          if (!input.transferMethod || !input.transferReference) {
            throw new ApiError("Le mode et la référence du transfert sont obligatoires.");
          }
        }
        if (input.action === "receive") requireRole(user, ["treasurer"]);
        if (input.action === "lock") requireRole(user, ["pastor"]);
        const updatedClosure: ClosureRecord = {
          ...closure,
          status: nextStatus[input.action],
          transfer_method: input.transferMethod ?? closure.transfer_method ?? null,
          transfer_reference: input.transferReference ?? closure.transfer_reference ?? null,
          updated_at: timestamp,
        };
        transaction.update(closureRef, {
          status: updatedClosure.status,
          transfer_method: updatedClosure.transfer_method,
          transfer_reference: updatedClosure.transfer_reference,
          updated_at: timestamp,
        });
        closure = updatedClosure;
      }

      if (!closure) throw new ApiError("La clôture n’a pas pu être préparée.", 500);
      const audit = db.collection("audit_log").doc();
      transaction.create(audit, {
        actor_uid: user.firebase_uid,
        action: input.action,
        entity_type: "clôture",
        entity_id: closure.id,
        details: { month: input.month, status: closure.status },
        created_at: timestamp,
      });
      response = closure;
    });
    return jsonNoStore({ closure: response });
  } catch (error) {
    return jsonError(error);
  }
}
