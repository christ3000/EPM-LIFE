import { type NextRequest } from "next/server";
import { ApiError, jsonError, requireRole, requireUser, resolveAssemblyScope } from "@/lib/api-auth";
import { byAssembly, collectionDocuments, db } from "@/lib/db";
import { jsonNoStore } from "@/lib/security";

export const dynamic = "force-dynamic";

const expenseStatuses = ["soumise", "validée", "payée", "rejetée"] as const;
function dateKey(value: unknown) {
  if (typeof value === "string") return value.slice(0, 10);
  if (value && typeof value === "object" && "toDate" in value && typeof value.toDate === "function") {
    return value.toDate().toISOString().slice(0, 10);
  }
  return "";
}

function amount(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function monthKey(date: string) {
  return date.slice(0, 7);
}

export async function GET(request: NextRequest) {
  try {
    const user = await requireUser(request);
    requireRole(user, ["admin", "regional_pastor", "pastor", "secretary", "treasurer", "movement_leader"]);
    const assemblyId = await resolveAssemblyScope(request, user);

    const searchParams = request.nextUrl.searchParams;
    const year = Number(searchParams.get("year") ?? new Date().getFullYear());
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      throw new ApiError("L’année sélectionnée est invalide.");
    }
    const currentMonth = new Date().toISOString().slice(0, 7);
    const requestedMonth = searchParams.get("month") ?? (year === Number(currentMonth.slice(0, 4)) ? currentMonth : `${year}-01`);
    if (!new RegExp(`^${year}-(0[1-9]|1[0-2])$`).test(requestedMonth)) {
      throw new ApiError("Le mois sélectionné est invalide.");
    }

    const startDate = `${year}-01-01`;
    const endDate = `${year}-12-31`;
    const inYear = (value: unknown) => {
      const date = dateKey(value);
      return date >= startDate && date <= endDate;
    };

    const [entries, expenses] = await Promise.all([
      collectionDocuments(byAssembly("treasury_entries", assemblyId)),
      collectionDocuments(byAssembly("expenses", assemblyId)),
    ]);
    const yearlyEntries = entries.filter((entry) => inYear(entry.entry_date));
    const yearlyExpenses = expenses.filter((expense) => inYear(expense.expense_date));
    const [services, activities] = await Promise.all([
      collectionDocuments(byAssembly("worship_services", assemblyId)),
      collectionDocuments(byAssembly("assembly_activities", assemblyId)),
    ]);
    const yearlyServices = services.filter((service) => inYear(service.service_date));
    const yearlyActivities = activities.filter((activity) => inYear(activity.event_date));

    const servicesWithAttendance = await Promise.all(yearlyServices.map(async (service) => {
      const attendanceSnapshot = await db.collection("worship_services").doc(service.id)
        .collection("attendance_counts").get();
      const counts = new Map(
        attendanceSnapshot.docs.map((item) => [item.id, amount(item.get("count"))]),
      );
      const attendance = {
        men: counts.get("Hommes") ?? 0,
        women: counts.get("Femmes") ?? 0,
        youth: (counts.get("Jeunes hommes") ?? 0) + (counts.get("Jeunes filles") ?? 0),
        children: counts.get("Enfants") ?? 0,
        leaders: counts.get("Dirigeants") ?? counts.get("Anciens") ?? 0,
        visitors: counts.get("Visiteurs") ?? counts.get("Autres") ?? 0,
        decisionMakers: counts.get("Décisionnaires") ?? 0,
      };
      return {
        id: service.id,
        date: dateKey(service.service_date),
        type: String(service.service_type ?? ""),
        designation: String(service.designation ?? service.service_type ?? ""),
        preacher: String(service.preacher ?? ""),
        attendance: {
          ...attendance,
          total: attendance.men + attendance.women + attendance.youth + attendance.children + attendance.visitors,
        },
      };
    }));

    const months = Array.from({ length: 12 }, (_, index) => {
      const month = `${year}-${String(index + 1).padStart(2, "0")}`;
      const monthEntries = yearlyEntries.filter((entry) => monthKey(dateKey(entry.entry_date)) === month);
      const monthExpenses = yearlyExpenses.filter((expense) => monthKey(dateKey(expense.expense_date)) === month);
      const monthServices = servicesWithAttendance.filter((service) => monthKey(service.date) === month);
      const monthActivities = yearlyActivities.filter((activity) => monthKey(dateKey(activity.event_date)) === month);
      const revenueByCategory: Record<string, number> = {};
      for (const entry of monthEntries) {
        const category = String(entry.category ?? "Autre");
        revenueByCategory[category] = (revenueByCategory[category] ?? 0) + amount(entry.amount);
      }

      const expensesByCategory: Record<string, number> = {};
      const expenseTotals: Record<string, number> = Object.fromEntries(expenseStatuses.map((status) => [status, 0]));
      for (const expense of monthExpenses) {
        const status = String(expense.status ?? "").toLocaleLowerCase("fr");
        const expenseAmount = amount(expense.amount);
        if (status in expenseTotals) expenseTotals[status] += expenseAmount;
        if (status === "payée") {
          const category = String(expense.category ?? "Autre");
          expensesByCategory[category] = (expensesByCategory[category] ?? 0) + expenseAmount;
        }
      }

      const attendance = monthServices.reduce((total, service) => ({
        men: total.men + service.attendance.men,
        women: total.women + service.attendance.women,
        youth: total.youth + service.attendance.youth,
        children: total.children + service.attendance.children,
        leaders: total.leaders + service.attendance.leaders,
        visitors: total.visitors + service.attendance.visitors,
        decisionMakers: total.decisionMakers + service.attendance.decisionMakers,
        total: total.total + service.attendance.total,
      }), {
        men: 0, women: 0, youth: 0, children: 0, leaders: 0, visitors: 0, decisionMakers: 0, total: 0,
      });

      return {
        month,
        label: new Intl.DateTimeFormat("fr-FR", { month: "short" })
          .format(new Date(`${month}-01T12:00:00`)).replace(".", ""),
        attendance,
        revenue: {
          total: monthEntries.reduce((total, entry) => total + amount(entry.amount), 0),
          byCategory: revenueByCategory,
        },
        expenses: {
          paid: expenseTotals.payée,
          submitted: expenseTotals.soumise,
          validated: expenseTotals.validée,
          rejected: expenseTotals.rejetée,
          byCategory: expensesByCategory,
        },
        serviceCount: monthServices.length,
        activityCount: monthActivities.length,
      };
    });

    const selectedEntries = yearlyEntries.filter((entry) => monthKey(dateKey(entry.entry_date)) === requestedMonth);
    const selectedExpenses = yearlyExpenses.filter((expense) => monthKey(dateKey(expense.expense_date)) === requestedMonth);
    const selectedActivities = yearlyActivities.filter((activity) => monthKey(dateKey(activity.event_date)) === requestedMonth);
    const selectedServices = servicesWithAttendance.filter((service) => monthKey(service.date) === requestedMonth);

    return jsonNoStore({
      year,
      selectedMonth: requestedMonth,
      canViewOperations: true,
      months,
      details: {
        entries: selectedEntries.map((entry) => ({
          id: String(entry.id),
          date: dateKey(entry.entry_date),
          category: String(entry.category ?? "Autre"),
          origin: String(entry.origin ?? ""),
          amount: amount(entry.amount),
          method: String(entry.payment_method ?? ""),
          destination: String(entry.destination ?? ""),
        })).sort((a, b) => b.date.localeCompare(a.date)),
        expenses: selectedExpenses.map((expense) => ({
          id: String(expense.id),
          date: dateKey(expense.expense_date),
          category: String(expense.category ?? "Autre"),
          label: String(expense.label ?? expense.category ?? "Dépense"),
          beneficiary: String(expense.beneficiary ?? ""),
          amount: amount(expense.amount),
          status: String(expense.status ?? "inconnu"),
        })).sort((a, b) => b.date.localeCompare(a.date)),
        services: selectedServices.sort((a, b) => b.date.localeCompare(a.date)),
        activities: selectedActivities.map((activity) => ({
          id: String(activity.id),
          date: dateKey(activity.event_date),
          title: String(activity.title ?? "Activité"),
          type: String(activity.event_type ?? "Autre"),
        })).sort((a, b) => a.date.localeCompare(b.date)),
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
