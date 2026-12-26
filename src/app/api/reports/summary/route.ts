import { type NextRequest } from "next/server";
import { ApiError, jsonError, requireRole, requireUser, resolveAssemblyScope } from "@/lib/api-auth";
import { byAssembly, collectionDocuments, db } from "@/lib/db";
import { jsonNoStore } from "@/lib/security";

export const dynamic = "force-dynamic";

const sundayServiceTypes = new Set(["Culte d’ensemble", "Culte des jeunes", "Culte des parents"]);

export async function GET(request: NextRequest) {
  try {
    const user = await requireUser(request);
    requireRole(user, ["admin", "regional_pastor", "pastor", "treasurer", "movement_leader", "secretary"]);
    const assemblyId = await resolveAssemblyScope(request, user);
    const serviceUrl = process.env.REPORTING_SERVICE_URL;
    const token = process.env.REPORTING_SERVICE_TOKEN;
    if (!serviceUrl || !token) throw new ApiError("Le service Python de rapports n’est pas configuré.", 503);
    const today = new Date().toISOString().slice(0, 10);
    const currentMonth = today.slice(0, 7);
    const [entries, expenses, services] = await Promise.all([
      collectionDocuments(byAssembly("treasury_entries", assemblyId)),
      collectionDocuments(byAssembly("expenses", assemblyId)),
      collectionDocuments(byAssembly("worship_services", assemblyId)),
    ]);
    const monthEntries = entries.filter((entry) => entry.entry_date?.slice(0, 7) === currentMonth);
    const monthExpenses = expenses.filter((expense) =>
      expense.expense_date?.slice(0, 7) === currentMonth && expense.status === "payée",
    );
    const latestSunday = services.filter((service) =>
      sundayServiceTypes.has(service.service_type) && service.service_date <= today,
    ).sort((a, b) => b.service_date.localeCompare(a.service_date))[0];
    let attendance = 0;
    if (latestSunday) {
      const counts = await collectionDocuments(
        db.collection("worship_services").doc(latestSunday.id).collection("attendance_counts"),
      );
      attendance = counts.reduce((sum, item) => sum + Number(item.count), 0);
    }
    const payload = {
      revenue: monthEntries.reduce((sum, entry) => sum + Number(entry.amount), 0),
      expenses: monthExpenses.reduce((sum, expense) => sum + Number(expense.amount), 0),
      to_transfer: monthEntries.filter((entry) => entry.destination === "Trésorerie générale")
        .reduce((sum, entry) => sum + Number(entry.amount), 0),
      attendance,
    };
    const response = await fetch(`${serviceUrl}/summary`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
      cache: "no-store",
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) throw new ApiError("Le service de rapports Python est indisponible.", 503);
    return jsonNoStore(await response.json());
  } catch (error) {
    return jsonError(error);
  }
}
