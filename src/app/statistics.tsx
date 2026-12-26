"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Activity,
  CalendarDays,
  ChartNoAxesColumn,
  ChevronDown,
  CircleAlert,
  Coins,
  UsersRound,
  Wallet,
} from "lucide-react";
import type { User } from "firebase/auth";

type MonthStats = {
  month: string;
  label: string;
  attendance: {
    men: number;
    women: number;
    youth: number;
    children: number;
    leaders: number;
    visitors: number;
    decisionMakers: number;
    total: number;
  };
  revenue: { total: number; byCategory: Record<string, number> };
  expenses: {
    paid: number;
    submitted: number;
    validated: number;
    rejected: number;
    byCategory: Record<string, number>;
  };
  serviceCount: number;
  activityCount: number;
};

type AttendanceDetails = MonthStats["attendance"];
type StatsDetails = {
  entries: Array<{ id: string; date: string; category: string; origin: string; amount: number; method: string; destination: string }>;
  expenses: Array<{ id: string; date: string; category: string; label: string; beneficiary: string; amount: number; status: string }>;
  services: Array<{ id: string; date: string; type: string; designation: string; preacher: string; attendance: AttendanceDetails }>;
  activities: Array<{ id: string; date: string; title: string; type: string }>;
};
type StatisticsData = {
  year: number;
  selectedMonth: string;
  canViewOperations: boolean;
  months: MonthStats[];
  details: StatsDetails;
};
type DemoEntry = { id: string; date: string; label: string; type: string; method: string; amount: number; destination: string };
type DemoExpense = { id: string; date: string; label: string; category: string; beneficiary: string; amount: number; status: string };
type DemoService = { id: string; date: string; type: string; designation?: string; preacher: string; attendance: number };
type DemoActivity = { id: string; date: string; title: string; type: string };
type Props = {
  demo: boolean;
  user: User | null;
  role: string;
  assemblyId: string;
  assemblyName: string;
  entries: DemoEntry[];
  expenses: DemoExpense[];
  services: DemoService[];
  activities: DemoActivity[];
  attendance: number[];
};

const monthNames = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];
const attendanceCategories = [
  { key: "men", label: "Hommes", color: "#2457b2" },
  { key: "women", label: "Femmes", color: "#cb3d4c" },
  { key: "youth", label: "Jeunes", color: "#e7a634" },
  { key: "children", label: "Enfants", color: "#218665" },
  { key: "leaders", label: "Dirigeants", color: "#7855ab" },
  { key: "visitors", label: "Visiteurs", color: "#5c779d" },
  { key: "decisionMakers", label: "Décisionnaires", color: "#b35b31" },
] as const;
const participantCategories = attendanceCategories.filter(
  (category) => category.key !== "leaders" && category.key !== "decisionMakers",
);
const currency = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });

function parseDemoDate(value: string) {
  const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return value;
  const french = value.trim().match(/^(\d{1,2})\s+([a-zà-ÿ.]+)\s+(\d{4})$/i);
  if (!french) return "";
  const stem = french[2].replace(".", "").toLocaleLowerCase("fr").slice(0, 3);
  const monthByStem: Record<string, string> = {
    jan: "01", fév: "02", mar: "03", avr: "04", mai: "05", jun: "06",
    jui: "07", aoû: "08", sep: "09", oct: "10", nov: "11", déc: "12",
  };
  const month = monthByStem[stem];
  return month ? `${french[3]}-${month}-${french[1].padStart(2, "0")}` : "";
}

function emptyAttendance(): AttendanceDetails {
  return { men: 0, women: 0, youth: 0, children: 0, leaders: 0, visitors: 0, decisionMakers: 0, total: 0 };
}

function createDemoStatistics(
  year: number,
  selectedMonth: string,
  props: Props,
): StatisticsData {
  const months: MonthStats[] = Array.from({ length: 12 }, (_, index) => {
    const month = `${year}-${String(index + 1).padStart(2, "0")}`;
    return {
      month,
      label: monthNames[index].slice(0, 3),
      attendance: emptyAttendance(),
      revenue: { total: 0, byCategory: {} },
      expenses: { paid: 0, submitted: 0, validated: 0, rejected: 0, byCategory: {} },
      serviceCount: 0,
      activityCount: 0,
    };
  });
  const selectedDetails: StatsDetails = { entries: [], expenses: [], services: [], activities: [] };
  const monthAt = (date: string) => months.find((month) => month.month === date.slice(0, 7));

  for (const entry of props.entries) {
    const date = parseDemoDate(entry.date);
    const month = monthAt(date);
    if (!month) continue;
    month.revenue.total += entry.amount;
    month.revenue.byCategory[entry.label] = (month.revenue.byCategory[entry.label] ?? 0) + entry.amount;
    if (month.month === selectedMonth) {
      selectedDetails.entries.push({
        id: entry.id, date, category: entry.label, origin: entry.type, amount: entry.amount,
        method: entry.method, destination: entry.destination,
      });
    }
  }
  for (const expense of props.expenses) {
    const date = parseDemoDate(expense.date);
    const month = monthAt(date);
    if (!month) continue;
    if (expense.status === "Payée") month.expenses.paid += expense.amount;
    else if (expense.status === "Validée") month.expenses.validated += expense.amount;
    else if (expense.status === "À valider") month.expenses.submitted += expense.amount;
    else if (expense.status === "Rejetée") month.expenses.rejected += expense.amount;
    if (expense.status === "Payée") {
      month.expenses.byCategory[expense.category] = (month.expenses.byCategory[expense.category] ?? 0) + expense.amount;
    }
    if (month.month === selectedMonth) {
      selectedDetails.expenses.push({
        id: expense.id, date, category: expense.category, label: expense.label,
        beneficiary: expense.beneficiary, amount: expense.amount, status: expense.status,
      });
    }
  }
  for (const service of props.services) {
    const month = monthAt(service.date);
    if (!month) continue;
    month.serviceCount += 1;
    month.attendance.total += service.attendance;
    if (month.month === selectedMonth) {
      selectedDetails.services.push({
        id: service.id, date: service.date, type: service.type,
        designation: service.designation ?? service.type, preacher: service.preacher,
        attendance: emptyAttendance(),
      });
    }
  }
  const latestService = [...props.services]
    .filter((service) => service.attendance > 0 && service.date <= new Date().toISOString().slice(0, 10))
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  if (latestService) {
    const latestMonth = monthAt(latestService.date);
    const categoryValues = props.attendance;
    if (latestMonth && categoryValues.length >= 7) {
      latestMonth.attendance.men = categoryValues[0] ?? 0;
      latestMonth.attendance.women = categoryValues[1] ?? 0;
      latestMonth.attendance.youth = categoryValues[2] ?? 0;
      latestMonth.attendance.children = categoryValues[3] ?? 0;
      latestMonth.attendance.leaders = categoryValues[4] ?? 0;
      latestMonth.attendance.visitors = categoryValues[5] ?? 0;
      latestMonth.attendance.decisionMakers = categoryValues[6] ?? 0;
      const serviceDetail = selectedMonth === latestMonth.month
        ? selectedDetails.services.find((service) => service.id === latestService.id)
        : undefined;
      if (serviceDetail) {
        Object.assign(serviceDetail.attendance, latestMonth.attendance);
        serviceDetail.attendance.total = [0, 1, 2, 3, 5].reduce((sum, index) => sum + (categoryValues[index] ?? 0), 0);
      }
    }
  }
  for (const activity of props.activities) {
    const date = parseDemoDate(activity.date);
    const month = monthAt(date);
    if (!month) continue;
    month.activityCount += 1;
    if (month.month === selectedMonth) {
      selectedDetails.activities.push({ id: activity.id, date, title: activity.title, type: activity.type });
    }
  }
  return {
    year,
    selectedMonth,
    canViewOperations: true,
    months,
    details: selectedDetails,
  };
}

function formatAmount(value: number) {
  return `${currency.format(value)} FCFA`;
}

function formatDay(value: string) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "short", year: "numeric" })
    .format(new Date(`${value}T12:00:00`));
}

function StatCard({ title, value, note, icon }: { title: string; value: string; note: string; icon: ReactNode }) {
  return <article className="statistics-kpi"><span className="statistics-kpi-icon">{icon}</span><div><span>{title}</span><strong>{value}</strong><small>{note}</small></div></article>;
}

export function StatisticsPage(props: Props) {
  const { demo, user, role, assemblyId, assemblyName, entries, expenses, services, activities, attendance } = props;
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const [selectedMonth, setSelectedMonth] = useState(new Date().toISOString().slice(0, 7));
  const [activeTab, setActiveTab] = useState<"attendance" | "entries" | "expenses" | "services" | "activities">("attendance");
  const [remoteData, setRemoteData] = useState<StatisticsData | null>(null);
  const [remoteAssemblyId, setRemoteAssemblyId] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (demo || !user) return;
    let active = true;
    void (async () => {
      try {
        const token = await user.getIdToken();
        const response = await fetch(`/api/statistics?assemblyId=${encodeURIComponent(assemblyId)}&year=${year}&month=${encodeURIComponent(selectedMonth)}`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
        });
        const payload = await response.json() as StatisticsData & { error?: string };
        if (!response.ok) throw new Error(payload.error || "Impossible de charger les statistiques.");
        if (active) {
          setRemoteData(payload);
          setRemoteAssemblyId(assemblyId);
          setError("");
        }
      } catch (caught) {
        if (active) setError(caught instanceof Error ? caught.message : "Impossible de charger les statistiques.");
      }
    })();
    return () => { active = false; };
  }, [demo, user, assemblyId, year, selectedMonth]);

  const demoData = useMemo(
    () => demo ? createDemoStatistics(year, selectedMonth, { demo, user, role, assemblyId, assemblyName, entries, expenses, services, activities, attendance }) : null,
    [demo, user, role, assemblyId, assemblyName, entries, expenses, services, activities, attendance, year, selectedMonth],
  );
  const data = demoData ?? (remoteAssemblyId === assemblyId ? remoteData : null);
  const loading = !demo && Boolean(user) &&
    (!remoteData || remoteAssemblyId !== assemblyId || remoteData.year !== year || remoteData.selectedMonth !== selectedMonth);

  const selectedStats = useMemo(() => data?.months.find((month) => month.month === selectedMonth), [data, selectedMonth]);
  const selectedTithes = selectedStats?.revenue.byCategory["Dîmes"] ?? 0;
  const selectedOfferings = Math.max(0, (selectedStats?.revenue.total ?? 0) - selectedTithes);
  const maxMoney = Math.max(1, ...(data?.months.flatMap((month) => [month.revenue.total, month.expenses.paid]) ?? [1]));
  const maxAttendance = Math.max(1, ...(data?.months.map((month) => month.attendance.total) ?? [1]));
  const yearOptions = Array.from({ length: 8 }, (_, index) => thisYear - 5 + index);

  function chooseMonth(month: string) {
    setError("");
    setSelectedMonth(month);
  }

  return (
    <section className="statistics-page">
      <header className="statistics-heading">
        <div><span className="eyebrow">ANALYSE DE L’ACTIVITÉ · {assemblyName.toLocaleUpperCase("fr")}</span><h1>Statistiques</h1><p>Suivez l’évolution mensuelle des présences, des cultes, des activités et de la trésorerie.</p></div>
        <div className="statistics-filters">
          <label><CalendarDays size={17} /><select aria-label="Année des statistiques" value={year} onChange={(event) => {
            const nextYear = Number(event.target.value);
            setError("");
            setYear(nextYear);
            if (selectedMonth.slice(0, 4) !== String(nextYear)) setSelectedMonth(`${nextYear}-01`);
          }}>{yearOptions.map((option) => <option key={option} value={option}>{option}</option>)}</select><ChevronDown size={15} /></label>
          <label><select aria-label="Mois des détails" value={selectedMonth} onChange={(event) => chooseMonth(event.target.value)}>{Array.from({ length: 12 }, (_, index) => {
            const month = `${year}-${String(index + 1).padStart(2, "0")}`;
            return <option key={month} value={month}>{monthNames[index]}</option>;
          })}</select><ChevronDown size={15} /></label>
        </div>
      </header>

      {error && <div className="statistics-error"><CircleAlert size={18} />{error}</div>}
      {loading && <div className="statistics-loading">Chargement des statistiques…</div>}
      {data && !loading && <>
        <div className="statistics-kpis">
          {data.canViewOperations && <>
            <StatCard title="Présences cumulées" value={currency.format(selectedStats?.attendance.total ?? 0)} note="Participants enregistrés ce mois" icon={<UsersRound size={20} />} />
            <StatCard title="Dîmes et offrandes" value={formatAmount(selectedStats?.revenue.total ?? 0)} note={`Quêtes et offrandes ${formatAmount(selectedOfferings)} · Dîmes ${formatAmount(selectedTithes)}`} icon={<Coins size={20} />} />
            <StatCard title="Dépenses payées" value={formatAmount(selectedStats?.expenses.paid ?? 0)} note={`À valider ${formatAmount(selectedStats?.expenses.submitted ?? 0)} · Validées ${formatAmount(selectedStats?.expenses.validated ?? 0)}`} icon={<Wallet size={20} />} />
            <StatCard title="Cultes programmés" value={currency.format(selectedStats?.serviceCount ?? 0)} note={`${currency.format(selectedStats?.activityCount ?? 0)} activités au calendrier`} icon={<Activity size={20} />} />
          </>}
          {!data.canViewOperations && <>
            <StatCard title="Dîmes et offrandes" value={formatAmount(selectedStats?.revenue.total ?? 0)} note={`Quêtes et offrandes ${formatAmount(selectedOfferings)} · Dîmes ${formatAmount(selectedTithes)}`} icon={<Coins size={20} />} />
            <StatCard title="Dépenses payées" value={formatAmount(selectedStats?.expenses.paid ?? 0)} note={`À valider ${formatAmount(selectedStats?.expenses.submitted ?? 0)} · Validées ${formatAmount(selectedStats?.expenses.validated ?? 0)}`} icon={<Wallet size={20} />} />
          </>}
        </div>

        {data.canViewOperations && <div className="statistics-panels">
          <section className="panel statistics-chart-panel">
            <div className="panel-heading"><div><span className="eyebrow">TENDANCE FINANCIÈRE</span><h2>Dîmes, offrandes et dépenses</h2><p>Comparaison mensuelle des dîmes et offrandes avec les dépenses effectivement payées</p></div><ChartNoAxesColumn size={20} /></div>
            <div className="statistics-money-chart">
              {data.months.map((month) => <button key={month.month} className={`statistics-money-month ${month.month === selectedMonth ? "selected" : ""}`} onClick={() => chooseMonth(month.month)} aria-label={`${monthNames[Number(month.month.slice(5)) - 1]} : dîmes et offrandes ${formatAmount(month.revenue.total)}, dépenses ${formatAmount(month.expenses.paid)}`}>
                <div className="statistics-money-bars"><i className="income" style={{ height: `${Math.max(month.revenue.total ? 4 : 0, month.revenue.total / maxMoney * 100)}%` }} /><i className="outgoing" style={{ height: `${Math.max(month.expenses.paid ? 4 : 0, month.expenses.paid / maxMoney * 100)}%` }} /></div>
                <span>{month.label}</span>
              </button>)}
            </div>
            <div className="statistics-legend"><span><i className="income" /> Dîmes et offrandes</span><span><i className="outgoing" /> Dépenses payées</span></div>
          </section>

          <section className="panel statistics-chart-panel">
            <div className="panel-heading"><div><span className="eyebrow">PARTICIPATION</span><h2>Présences par catégorie</h2><p>Effectifs cumulés par mois, par culte enregistré</p></div><UsersRound size={20} /></div>
            <div className="statistics-attendance-chart">
              {data.months.map((month) => <button key={month.month} className={`statistics-attendance-month ${month.month === selectedMonth ? "selected" : ""}`} onClick={() => chooseMonth(month.month)} aria-label={`${monthNames[Number(month.month.slice(5)) - 1]} : ${month.attendance.total} participants`}>
                <div className="statistics-stacked-bar" style={{ height: `${Math.max(month.attendance.total ? 5 : 0, month.attendance.total / maxAttendance * 100)}%` }}>
                  {participantCategories.map((category) => <i key={category.key} title={`${category.label}: ${month.attendance[category.key]}`} style={{ background: category.color, flex: month.attendance[category.key] }} />)}
                </div><span>{month.label}</span>
              </button>)}
            </div>
            <div className="statistics-legend statistics-attendance-legend">{participantCategories.map((category) => <span key={category.key}><i style={{ background: category.color }} />{category.label}</span>)}</div>
            {props.demo && <p className="statistics-note">La ventilation par catégorie de la démo n’est disponible que pour le dernier culte avec effectifs saisis.</p>}
          </section>

          <section className="panel statistics-chart-panel statistics-activity-panel">
            <div className="panel-heading"><div><span className="eyebrow">ACTIVITÉ MENSUELLE</span><h2>Cultes et activités</h2><p>Nombre de cultes et d’activités enregistrés</p></div><CalendarDays size={20} /></div>
            <div className="statistics-count-chart">
              {data.months.map((month) => {
                const maxCount = Math.max(1, ...data.months.map((item) => item.serviceCount + item.activityCount));
                return <button key={month.month} className={`statistics-count-month ${month.month === selectedMonth ? "selected" : ""}`} onClick={() => chooseMonth(month.month)} aria-label={`${monthNames[Number(month.month.slice(5)) - 1]} : ${month.serviceCount} cultes et ${month.activityCount} activités`}>
                  <div><i className="service-count" style={{ height: `${(month.serviceCount / maxCount) * 100}%` }} /><i className="activity-count" style={{ height: `${(month.activityCount / maxCount) * 100}%` }} /></div><span>{month.label}</span>
                </button>;
              })}
            </div>
            <div className="statistics-legend"><span><i className="service-count" /> Cultes</span><span><i className="activity-count" /> Activités</span></div>
          </section>
        </div>}

        <section className="panel statistics-details">
          <div className="panel-heading"><div><span className="eyebrow">DÉTAILS DU MOIS</span><h2>{monthNames[Number(selectedMonth.slice(5)) - 1]} {year}</h2><p>Consultez les données détaillées et leur statut pour le mois sélectionné.</p></div></div>
          <div className="statistics-tabs">
            {data.canViewOperations && <button className={activeTab === "attendance" ? "active" : ""} onClick={() => setActiveTab("attendance")}>Présences</button>}
            <button className={activeTab === "entries" ? "active" : ""} onClick={() => setActiveTab("entries")}>Dîmes et offrandes</button>
            <button className={activeTab === "expenses" ? "active" : ""} onClick={() => setActiveTab("expenses")}>Dépenses</button>
            {data.canViewOperations && <><button className={activeTab === "services" ? "active" : ""} onClick={() => setActiveTab("services")}>Cultes</button><button className={activeTab === "activities" ? "active" : ""} onClick={() => setActiveTab("activities")}>Activités</button></>}
          </div>
          {data.canViewOperations && activeTab === "attendance" && <div className="statistics-category-grid">{attendanceCategories.map((category) => <article key={category.key}><span><i style={{ background: category.color }} />{category.label}</span><strong>{currency.format(selectedStats?.attendance[category.key] ?? 0)}</strong></article>)}</div>}
          {activeTab === "entries" && <div className="statistics-table-wrap"><table><thead><tr><th>Date</th><th>Rubrique</th><th>Origine</th><th>Mode</th><th>Destination</th><th className="align-right">Montant</th></tr></thead><tbody>{data.details.entries.map((entry) => <tr key={entry.id}><td>{formatDay(entry.date)}</td><td>{entry.category}</td><td>{entry.origin || "—"}</td><td>{entry.method || "—"}</td><td>{entry.destination || "—"}</td><td className="align-right">{formatAmount(entry.amount)}</td></tr>)}</tbody></table>{data.details.entries.length === 0 && <p className="statistics-empty">Aucune dîme ou offrande enregistrée pour ce mois.</p>}</div>}
          {activeTab === "expenses" && <div className="statistics-table-wrap"><table><thead><tr><th>Date</th><th>Dépense</th><th>Catégorie</th><th>Bénéficiaire</th><th>Statut</th><th className="align-right">Montant</th></tr></thead><tbody>{data.details.expenses.map((expense) => <tr key={expense.id}><td>{formatDay(expense.date)}</td><td>{expense.label}</td><td>{expense.category}</td><td>{expense.beneficiary || "—"}</td><td><span className={`statistics-status status-${expense.status.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, "-")}`}>{expense.status}</span></td><td className="align-right">{formatAmount(expense.amount)}</td></tr>)}</tbody></table>{data.details.expenses.length === 0 && <p className="statistics-empty">Aucune dépense enregistrée pour ce mois.</p>}</div>}
          {data.canViewOperations && activeTab === "services" && <div className="statistics-table-wrap"><table><thead><tr><th>Date</th><th>Culte</th><th>Type</th><th>Prédicateur</th><th className="align-right">Participants</th></tr></thead><tbody>{data.details.services.map((service) => <tr key={service.id}><td>{formatDay(service.date)}</td><td>{service.designation}</td><td>{service.type}</td><td>{service.preacher || "—"}</td><td className="align-right">{currency.format(service.attendance.total)}</td></tr>)}</tbody></table>{data.details.services.length === 0 && <p className="statistics-empty">Aucun culte enregistré pour ce mois.</p>}</div>}
          {data.canViewOperations && activeTab === "activities" && <div className="statistics-table-wrap"><table><thead><tr><th>Date</th><th>Activité</th><th>Type</th></tr></thead><tbody>{data.details.activities.map((activity) => <tr key={activity.id}><td>{formatDay(activity.date)}</td><td>{activity.title}</td><td>{activity.type}</td></tr>)}</tbody></table>{data.details.activities.length === 0 && <p className="statistics-empty">Aucune activité enregistrée pour ce mois.</p>}</div>}
        </section>
      </>}
    </section>
  );
}
