import { type NextRequest } from "next/server";
import { jsonError, requireUser, resolveAssemblyScope } from "@/lib/api-auth";
import { byAssembly, collectionDocuments, db } from "@/lib/db";
import { jsonNoStore } from "@/lib/security";

export const dynamic = "force-dynamic";

const sundayServiceTypes = new Set(["Culte d’ensemble", "Culte des jeunes", "Culte des parents"]);

export async function GET(request: NextRequest) {
  try {
    const user = await requireUser(request);
    const assemblyId = await resolveAssemblyScope(request, user);
    const today = new Date().toISOString().slice(0, 10);
    const currentMonth = today.slice(0, 7);
    const [entries, expenses] = await Promise.all([
      collectionDocuments(byAssembly("treasury_entries", assemblyId)),
      collectionDocuments(byAssembly("expenses", assemblyId)),
    ]);
    const monthEntries = entries.filter((entry) => entry.entry_date?.slice(0, 7) === currentMonth);
    const monthExpenses = expenses.filter((expense) => expense.expense_date?.slice(0, 7) === currentMonth);
    const finance = {
      monthly_revenue: monthEntries.reduce((sum, entry) => sum + Number(entry.amount), 0),
      monthly_expenses: monthExpenses.filter((expense) => expense.status === "payée")
        .reduce((sum, expense) => sum + Number(expense.amount), 0),
      to_transfer: monthEntries.filter((entry) => entry.destination === "Trésorerie générale")
        .reduce((sum, entry) => sum + Number(entry.amount), 0),
    };

    if (user.role === "cac") {
      return jsonNoStore({
        finance,
        pendingExpenses: expenses.filter((expense) => expense.status === "soumise").length,
        role: user.role,
      });
    }

    const services = await collectionDocuments(byAssembly("worship_services", assemblyId));
    const upcoming = services.filter((service) => service.service_date >= today)
      .sort((a, b) => a.service_date.localeCompare(b.service_date))
      .slice(0, 4)
      .map((service) => ({
        id: service.id,
        service_date: service.service_date,
        service_type: service.service_type,
        preacher: service.preacher ?? null,
      }));

    const latestSunday = services.filter((service) =>
      sundayServiceTypes.has(service.service_type) && service.service_date <= today,
    ).sort((a, b) => b.service_date.localeCompare(a.service_date))[0];
    const attendanceByCategory: Record<string, number> = {};
    let latestAttendance = 0;
    if (latestSunday) {
      const attendance = await collectionDocuments(
        db.collection("worship_services").doc(latestSunday.id).collection("attendance_counts"),
      );
      const counts = new Map(attendance.map((item) => [item.id, Number(item.count)]));
      const men = counts.get("Hommes") ?? 0;
      const women = counts.get("Femmes") ?? 0;
      const youngMen = counts.get("Jeunes hommes") ?? 0;
      const youngWomen = counts.get("Jeunes filles") ?? 0;
      const children = counts.get("Enfants") ?? 0;
      const leaders = counts.get("Dirigeants") ?? counts.get("Anciens") ?? 0;
      const visitors = counts.get("Visiteurs") ?? counts.get("Autres") ?? 0;
      const decisionMakers = counts.get("Décisionnaires") ?? 0;
      latestAttendance = men + women + youngMen + youngWomen + children + visitors;
      Object.assign(attendanceByCategory, {
        Hommes: men,
        Femmes: women,
        Jeunes: youngMen + youngWomen,
        Enfants: children,
        Dirigeants: leaders,
        Visiteurs: visitors,
        Décisionnaires: decisionMakers,
      });
    }

    return jsonNoStore({
      finance,
      latestAttendance,
      attendanceByCategory,
      upcomingServices: upcoming,
      pendingExpenses: expenses.filter((expense) => expense.status === "soumise").length,
      role: user.role,
    });
  } catch (error) {
    return jsonError(error);
  }
}
