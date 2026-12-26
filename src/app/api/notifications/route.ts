import { type NextRequest } from "next/server";
import { ApiError, jsonError, requireUser } from "@/lib/api-auth";
import { byAssembly, collectionDocuments, db } from "@/lib/db";
import { jsonNoStore } from "@/lib/security";

export const dynamic = "force-dynamic";

type NotificationDestination = "expenses" | "closure" | "admin";
type AppNotification = {
  id: string;
  title: string;
  message: string;
  createdAt: string;
  destination: NotificationDestination;
};

function monthLabel(value: string) {
  const month = value.slice(0, 7);
  return new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" })
    .format(new Date(`${month}-01T12:00:00`));
}

export async function GET(request: NextRequest) {
  try {
    const user = await requireUser(request);
    if (!user.assembly_id && user.role !== "admin" && user.role !== "regional_pastor") {
      throw new ApiError("Aucune assemblée n’est associée à votre profil.", 403);
    }

    const canReviewExpenses = user.role === "pastor" || user.role === "cac";
    const canPayExpenses = user.role === "treasurer";
    const canProgressClosure = ["treasurer", "pastor"].includes(user.role);
    const [expenses, closures, registrations] = await Promise.all([
      canReviewExpenses || canPayExpenses
        ? collectionDocuments(byAssembly("expenses", user.assembly_id))
        : Promise.resolve([]),
      canProgressClosure
        ? collectionDocuments(byAssembly("monthly_closures", user.assembly_id))
        : Promise.resolve([]),
      user.role === "admin"
        ? collectionDocuments(db.collection("registration_requests").where("status", "==", "pending"))
        : Promise.resolve([]),
    ]);

    const notifications: AppNotification[] = [];

    for (const expense of expenses) {
      if (canReviewExpenses && expense.status === "soumise" && expense.created_by !== user.firebase_uid) {
        const needsSecondReview = Number(expense.amount) >= 50000 && Boolean(expense.validated_by);
        if (!needsSecondReview || expense.validated_by !== user.firebase_uid) {
          notifications.push({
            id: `expense-${expense.id}`,
            title: needsSecondReview ? "Seconde validation de dépense requise" : "Dépense à valider",
            message: `${expense.category} · ${Number(expense.amount).toLocaleString("fr-FR")} FCFA · ${expense.beneficiary}`,
            createdAt: expense.updated_at ?? expense.created_at ?? "",
            destination: "expenses",
          });
        }
      }
      if (canPayExpenses && expense.status === "validée") {
        notifications.push({
          id: `payment-${expense.id}`,
          title: "Dépense validée à payer",
          message: `${expense.category} · ${Number(expense.amount).toLocaleString("fr-FR")} FCFA · ${expense.beneficiary}`,
          createdAt: expense.updated_at ?? expense.created_at ?? "",
          destination: "expenses",
        });
      }
    }

    for (const closure of closures) {
      const nextAction = user.role === "treasurer"
        ? ({
          préparée: "Valider la clôture préparée",
          validée_pasteur: "Enregistrer le transfert mensuel",
          transférée: "Confirmer la réception du transfert",
        } as Record<string, string>)[closure.status]
        : ({
          validée_trésorière: "Valider la clôture mensuelle",
          reçue: "Verrouiller la clôture mensuelle",
        } as Record<string, string>)[closure.status];
      if (!nextAction) continue;
      notifications.push({
        id: `closure-${closure.id}-${closure.status}`,
        title: nextAction,
        message: `Clôture de ${monthLabel(closure.month)} à traiter.`,
        createdAt: closure.updated_at ?? closure.created_at ?? "",
        destination: "closure",
      });
    }

    if (user.role === "admin" && registrations.length > 0) {
      notifications.push({
        id: "registration-requests",
        title: "Demandes d’inscription à examiner",
        message: `${registrations.length} demande${registrations.length > 1 ? "s" : ""} en attente de validation.`,
        createdAt: registrations
          .map((item) => String(item.requested_at ?? ""))
          .sort()
          .at(-1) ?? "",
        destination: "admin",
      });
    }

    notifications.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return jsonNoStore({ notifications });
  } catch (error) {
    return jsonError(error);
  }
}
