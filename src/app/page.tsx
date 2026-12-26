"use client";

import {
  ArrowDownToLine,
  ArrowRight,
  Bell,
  Building2,
  ChartNoAxesColumn,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Clock3,
  Database,
  Eye,
  EyeOff,
  FileCheck2,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Plus,
  Search,
  ShieldCheck,
  Settings,
  Sun,
  UserRound,
  UsersRound,
  Wallet,
  X,
} from "lucide-react";
import {
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  signInWithCustomToken,
  signOut,
  updatePassword,
  type User,
} from "firebase/auth";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { firebaseAuth, hasFirebaseConfig, uploadReceipt } from "@/lib/firebase-client";
import { ReferenceDataPage } from "./reference-data";
import { StatisticsPage } from "./statistics";

type View = "dashboard" | "treasury" | "services" | "activities" | "admin" | "reference-users" | "reference-assemblies" | "statistics";
type AppRole = "admin" | "regional_pastor" | "treasurer" | "pastor" | "cac" | "movement_leader" | "secretary";
type Region = { id: string; name: string };
type Assembly = { id: string; region_id: string; name: string; region?: string };
type TreasuryTab = "caisse" | "expenses" | "closure";
type Theme = "light" | "dark";
type NotificationItem = {
  id: string;
  title: string;
  message: string;
  createdAt: string;
  destination: "expenses" | "closure" | "admin";
};
const treasuryIncomeCategories = [
  "Quêtes des dimanches",
  "Enveloppes des contributions",
  "Offrandes d’évangélisation",
  "Quêtes du mercredi",
  "Quêtes du vendredi",
  "Dîmes",
  "Sainte-Cène",
  "Spécial",
] as const;
type Entry = {
  id: string;
  apiId?: string;
  date: string;
  label: string;
  type: string;
  method: string;
  amount: number;
  destination: string;
};
type Expense = {
  id: string;
  date: string;
  label: string;
  category: string;
  beneficiary: string;
  amount: number;
  status: "À valider" | "Validée" | "Payée" | "Rejetée";
  scope?: "locale" | "nationale";
  receipt?: string;
  apiId?: string;
  firstApproval?: boolean;
};
type Service = {
  id: string;
  date: string;
  type: string;
  preacher: string;
  attendance: number;
  designation?: string;
  startTime?: string;
  endTime?: string;
  directionLeader?: string;
  adorationLeader?: string;
  adorationReferences?: string;
  adorationContent?: string;
  sermonReferences?: string;
  sermonPoints?: string[];
  announcements?: string;
  openingPrayerLeader?: string;
  teachingLeader?: string;
  teachingContent?: string;
  prayerLeader?: string;
  prayerTopics?: string[];
  offeringAmount?: number | null;
};
type ActivityType = "Veillée" | "Évangélisation" | "Culte" | "Réunion" | "Formation" | "Jeunesse" | "Autre";
type ActivityColor = "blue" | "red" | "green" | "gold" | "purple";
type ActivityEvent = {
  id: string;
  date: string;
  title: string;
  type: ActivityType;
  color: ActivityColor;
  startTime?: string;
  details?: string;
};
type ActivityFormValues = Omit<ActivityEvent, "id">;
const attendanceFields = ["Hommes", "Femmes", "Jeunes hommes", "Jeunes filles", "Enfants", "Dirigeants", "Visiteurs", "Décisionnaires"] as const;
type AttendanceField = (typeof attendanceFields)[number];
type AttendanceDetails = Record<AttendanceField, number>;
type ServiceFormValues = {
  serviceDate: string;
  serviceType: string;
  designation: string;
  startTime: string;
  endTime: string;
  directionLeader: string;
  adorationLeader: string;
  adorationReferences: string;
  adorationContent: string;
  preacher: string;
  sermonReferences: string;
  sermonPoints: string;
  announcements: string;
  openingPrayerLeader: string;
  teachingLeader: string;
  teachingContent: string;
  prayerLeader: string;
  prayerTopics: string;
  offeringAmount: string;
};
type DashboardData = {
  monthlyRevenue: number;
  monthlyExpenses: number;
  toTransfer: number;
  latestAttendance: number;
  attendanceByCategory: Record<string, number>;
  pendingExpenses: number;
};

const demoEnabled = process.env.NEXT_PUBLIC_ENABLE_DEMO !== "false";
const categories = ["Hommes", "Femmes", "Jeunes", "Enfants", "Dirigeants", "Visiteurs", "Décisionnaires"];
const initialAttendance = [64, 98, 0, 72, 12, 25, 0];
const newAttendanceDetails = (): AttendanceDetails => ({
  Hommes: 0,
  Femmes: 0,
  "Jeunes hommes": 0,
  "Jeunes filles": 0,
  Enfants: 0,
  Dirigeants: 0,
  Visiteurs: 0,
  Décisionnaires: 0,
});
const newServiceForm = (): ServiceFormValues => ({
  serviceDate: new Date().toISOString().slice(0, 10),
  serviceType: "Culte d’ensemble",
  designation: "Culte d’ensemble",
  startTime: "08:00",
  endTime: "11:30",
  directionLeader: "",
  adorationLeader: "",
  adorationReferences: "",
  adorationContent: "",
  preacher: "",
  sermonReferences: "",
  sermonPoints: "",
  announcements: "",
  openingPrayerLeader: "",
  teachingLeader: "",
  teachingContent: "",
  prayerLeader: "",
  prayerTopics: "",
  offeringAmount: "",
});

const initialEntries: Entry[] = [
  { id: "REC-004", date: "29 nov. 2026", label: "Quêtes des dimanches", type: "Culte dominical", method: "Espèces", amount: 116500, destination: "Trésorerie générale" },
  { id: "REC-003", date: "29 nov. 2026", label: "Dîmes", type: "Culte dominical", method: "Espèces", amount: 278000, destination: "Trésorerie générale" },
  { id: "REC-002", date: "22 nov. 2026", label: "Sainte-Cène", type: "Culte dominical", method: "Virement", amount: 41000, destination: "Caisse locale" },
  { id: "REC-001", date: "20 nov. 2026", label: "Quêtes du vendredi", type: "Culte du vendredi", method: "Espèces", amount: 22500, destination: "Caisse locale" },
];

const initialExpenses: Expense[] = [
  { id: "DEP-028", date: "02 déc. 2026", label: "Facture d’électricité", category: "Électricité", beneficiary: "CIE", amount: 65000, status: "À valider" },
  { id: "DEP-027", date: "30 nov. 2026", label: "Facture d’eau", category: "Eau", beneficiary: "SODECI", amount: 28500, status: "À valider" },
  { id: "DEP-026", date: "26 nov. 2026", label: "Fournitures de bureau", category: "Autre", beneficiary: "Librairie Bethanie", amount: 18750, status: "Payée" },
  { id: "DEP-025", date: "20 nov. 2026", label: "Entretien du temple", category: "Autre", beneficiary: "Équipe locale", amount: 45000, status: "Validée" },
];

const initialServices: Service[] = [
  { id: "CUL-042", date: "2026-12-06", type: "Culte d’ensemble", designation: "Culte des parents", startTime: "08:00", endTime: "11:30", directionLeader: "Ancien Kouamé", adorationLeader: "Sœur Amani", adorationReferences: "Psaume 100", adorationContent: "Louange et adoration", preacher: "Pasteur Brou", sermonReferences: "Jean 15:1-8", sermonPoints: ["Demeurer en Christ", "Porter du fruit"], announcements: "Répétition de la chorale samedi.", attendance: 0 },
  { id: "CUL-041", date: "2026-11-29", type: "Culte d’ensemble", designation: "Culte des parents", startTime: "08:00", endTime: "11:30", directionLeader: "Ancien Kouamé", adorationLeader: "Sœur Amani", adorationReferences: "Psaume 100", adorationContent: "Louange et adoration", preacher: "Pasteur N’Guessan", sermonReferences: "Romains 12:1-2", sermonPoints: ["Le service dans l’église", "Une vie renouvelée"], announcements: "Prochaine réunion des parents dimanche prochain.", attendance: 259 },
  { id: "CUL-040", date: "2026-11-27", type: "Vendredi soir", designation: "Culte de prière", startTime: "19:00", endTime: "21:00", directionLeader: "Ancien Tanoh", openingPrayerLeader: "Frère Koffi", teachingLeader: "Ancien Tanoh", teachingContent: "Enseignement sur la foi", prayerLeader: "Sœur Amani", prayerTopics: ["Familles", "Mission de l’église"], offeringAmount: 22500, preacher: "Ancien Tanoh", attendance: 84 },
  { id: "CUL-039", date: "2026-11-25", type: "Mercredi soir", designation: "Enseignement biblique", startTime: "19:00", endTime: "20:30", directionLeader: "Pasteur Brou", openingPrayerLeader: "Frère Koffi", teachingLeader: "Pasteur Brou", teachingContent: "Étude biblique et échanges", preacher: "Pasteur Brou", attendance: 102 },
];

const activityTypeOptions: ActivityType[] = ["Veillée", "Évangélisation", "Culte", "Réunion", "Formation", "Jeunesse", "Autre"];
const activityColorOptions: { value: ActivityColor; label: string }[] = [
  { value: "blue", label: "Bleu" },
  { value: "red", label: "Rouge" },
  { value: "green", label: "Vert" },
  { value: "gold", label: "Jaune" },
  { value: "purple", label: "Violet" },
];

function createDemoActivities(year: number): ActivityEvent[] {
  const examples: Omit<ActivityEvent, "id" | "date">[] = [
    { title: "Journée d’évangélisation", type: "Évangélisation", color: "red", startTime: "09:00", details: "Sortie d’évangélisation dans le quartier." },
    { title: "Réunion des responsables", type: "Réunion", color: "blue", startTime: "10:00", details: "Rencontre de coordination des responsables." },
    { title: "Veillée de prière", type: "Veillée", color: "purple", startTime: "21:00", details: "Temps de prière et d’intercession." },
    { title: "Culte spécial", type: "Culte", color: "green", startTime: "08:00", details: "Célébration et communion fraternelle." },
    { title: "Formation biblique", type: "Formation", color: "gold", startTime: "14:00", details: "Formation des ouvriers de l’assemblée." },
    { title: "Activité de la jeunesse", type: "Jeunesse", color: "blue", startTime: "15:00", details: "Rencontre et activité des jeunes." },
    { title: "Campagne d’évangélisation", type: "Évangélisation", color: "red", startTime: "09:00", details: "Activité missionnaire de l’assemblée." },
    { title: "Réunion de prière", type: "Réunion", color: "purple", startTime: "18:00", details: "Prière communautaire." },
    { title: "Journée des familles", type: "Autre", color: "green", startTime: "09:00", details: "Activité fraternelle pour les familles." },
    { title: "Séminaire de formation", type: "Formation", color: "gold", startTime: "09:00", details: "Enseignement et formation des membres." },
    { title: "Culte d’action de grâce", type: "Culte", color: "blue", startTime: "08:00", details: "Culte spécial de reconnaissance." },
    { title: "Veillée de fin d’année", type: "Veillée", color: "red", startTime: "21:00", details: "Veillée de prière et d’action de grâce." },
  ];
  const days = [17, 12, 21, 19, 16, 13, 18, 15, 20, 17, 22, 31];
  return examples.map((event, index) => ({
    ...event,
    id: `DEMO-ACT-${index + 1}`,
    date: `${year}-${String(index + 1).padStart(2, "0")}-${String(days[index]).padStart(2, "0")}`,
  }));
}

function formatAmount(amount: number) {
  return `${new Intl.NumberFormat("fr-FR").format(amount)} F`;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(`${value}T12:00:00`));
}

function dateKeyFromDisplay(value: string) {
  const isoDate = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoDate) return value;
  const frenchDate = value.trim().match(/^(\d{1,2})\s+([a-zà-ÿ.]+)\s+(\d{4})$/i);
  if (!frenchDate) return "";
  const monthToken = frenchDate[2].normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\./g, "").toLowerCase();
  const monthNumber = monthToken.startsWith("juin") ? "06"
    : monthToken.startsWith("juil") ? "07"
      : ({
        jan: "01", fev: "02", mar: "03", avr: "04", mai: "05", aou: "08",
        sep: "09", oct: "10", nov: "11", dec: "12",
      } as Record<string, string>)[monthToken.slice(0, 3)];
  return monthNumber ? `${frenchDate[3]}-${monthNumber}-${frenchDate[1].padStart(2, "0")}` : "";
}

function monthLabel(month: string) {
  return new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" })
    .format(new Date(`${month}-01T12:00:00`));
}

function firstDateForCategory(month: string, category: string) {
  const expectedWeekday: Record<string, number> = {
    "Quêtes des dimanches": 0,
    "Quêtes du mercredi": 3,
    "Quêtes du vendredi": 5,
  };
  const date = new Date(`${month}-01T12:00:00`);
  const weekday = expectedWeekday[category];
  if (weekday !== undefined) date.setDate(1 + ((weekday - date.getDay() + 7) % 7));
  return `${month}-${String(date.getDate()).padStart(2, "0")}`;
}

function entryRegisterKind(entry: Entry, date = dateKeyFromDisplay(entry.date)) {
  const category = entry.label.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’']/g, "").toLowerCase();
  if (category.includes("quete") && category.includes("dimanche")) return "sunday";
  if (category.includes("enveloppe")) return "envelopes";
  if (category.includes("evangelis") || category.includes("evangeliste")) return "evangelization";
  if (category === "dimes") return "tithes";
  if (category.includes("mercredi")) return "wednesday";
  if (category.includes("vendredi")) return "friday";
  if (category === "offrandes") {
    const weekday = date ? new Date(`${date}T12:00:00`).getDay() : -1;
    if (weekday === 0) return "sunday";
    if (weekday === 3) return "wednesday";
    if (weekday === 5) return "friday";
    return "other";
  }
  return "other";
}

function entryDestination(category: string, entryDate: string) {
  const isSundayOffering = category === "Quêtes des dimanches"
    || (category === "Offrandes" && new Date(`${entryDate}T12:00:00`).getDay() === 0);
  if (category === "Dîmes" || isSundayOffering) return "Trésorerie générale";
  if (["Enveloppes des contributions", "Offrandes d’évangélisation", "Contributions à l’Évangéliste", "Spécial"].includes(category)) {
    return "À préciser";
  }
  return "Caisse locale";
}

async function authedFetch(user: User, path: string, init?: RequestInit) {
  const token = await user.getIdToken();
  return fetch(path, {
    ...init,
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
      ...init?.headers,
    },
    cache: "no-store",
  });
}

function BrandMark({ inverse = false }: { inverse?: boolean }) {
  return (
    <span className={`brand-mark${inverse ? " brand-mark-inverse" : ""}`} aria-hidden="true">
      <span />
      <span />
    </span>
  );
}

function AccountSecurity({ user, demo }: { user: User | null; demo: boolean }) {
  const [identifier, setIdentifier] = useState("");
  const [username, setUsername] = useState("");
  const [profileLoading, setProfileLoading] = useState(Boolean(user && !demo));
  const [usernameSaving, setUsernameSaving] = useState(false);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [usernameError, setUsernameError] = useState("");
  const [usernameSuccess, setUsernameSuccess] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [passwordSuccess, setPasswordSuccess] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  useEffect(() => {
    if (demo || !user) return;
    let active = true;
    authedFetch(user, "/api/profile")
      .then(async (response) => {
        const payload = await response.json() as {
          profile?: { login_identifier?: string; username?: string };
          error?: string;
        };
        if (!response.ok) throw new Error(payload.error ?? "Impossible de charger les identifiants du compte.");
        if (active) {
          setIdentifier(payload.profile?.login_identifier ?? "");
          setUsername(payload.profile?.username ?? "");
        }
      })
      .catch((reason: unknown) => {
        if (active) setUsernameError(reason instanceof Error ? reason.message : "Impossible de charger les identifiants du compte.");
      })
      .finally(() => {
        if (active) setProfileLoading(false);
      });
    return () => { active = false; };
  }, [demo, user]);

  async function saveUsername(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
    setUsernameError("");
    setUsernameSuccess("");
    setUsernameSaving(true);
    try {
      const response = await authedFetch(user, "/api/profile/credentials", {
        method: "POST",
        body: JSON.stringify({ username }),
      });
      const payload = await response.json() as { username?: string; error?: string };
      if (!response.ok || !payload.username) {
        throw new Error(payload.error ?? "Impossible de modifier le nom d’utilisateur.");
      }
      setUsername(payload.username);
      setUsernameSuccess("Nom d’utilisateur modifié.");
    } catch (reason) {
      setUsernameError(reason instanceof Error ? reason.message : "Impossible de modifier le nom d’utilisateur.");
    } finally {
      setUsernameSaving(false);
    }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
    setPasswordError("");
    setPasswordSuccess("");
    if (newPassword !== confirmPassword) {
      setPasswordError("Les nouveaux mots de passe ne correspondent pas.");
      return;
    }
    if (newPassword.length < 12) {
      setPasswordError("Choisissez un mot de passe d’au moins 12 caractères.");
      return;
    }
    if (!user.email) {
      setPasswordError("Le compte ne dispose pas d’une adresse d’authentification pour vérifier le mot de passe actuel.");
      return;
    }

    setPasswordSaving(true);
    try {
      const credential = EmailAuthProvider.credential(user.email, currentPassword);
      await reauthenticateWithCredential(user, credential);
      await updatePassword(user, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordSuccess("Mot de passe modifié.");
    } catch (reason) {
      const code = typeof reason === "object" && reason !== null && "code" in reason ? String(reason.code) : "";
      if (["auth/invalid-credential", "auth/wrong-password", "auth/invalid-login-credentials"].includes(code)) {
        setPasswordError("Le mot de passe actuel est incorrect.");
      } else if (code === "auth/requires-recent-login") {
        setPasswordError("Reconnectez-vous puis réessayez de modifier votre mot de passe.");
      } else {
        setPasswordError(reason instanceof Error ? reason.message : "Impossible de modifier le mot de passe.");
      }
    } finally {
      setPasswordSaving(false);
    }
  }

  return (
    <section className="account-security">
      <div>
        <span className="eyebrow">SÉCURITÉ DU COMPTE</span>
        <p className="muted">L’identifiant reste fixe. Vous pouvez modifier votre nom d’utilisateur et votre mot de passe.</p>
      </div>
      {demo ? <p className="login-help">Les modifications de compte sont désactivées en mode démonstration.</p>
        : profileLoading ? <p className="login-help" role="status">Chargement des identifiants…</p>
          : <>
            <div className="account-security-identifiers"><span>Identifiant</span><b>{identifier || "Non renseigné"}</b></div>
            <form className="account-security-form" onSubmit={saveUsername}>
              <label className="field-label" htmlFor="account-username">Nom d’utilisateur</label>
              <input id="account-username" autoComplete="username" required minLength={3} maxLength={64} pattern="[a-zA-Z0-9][a-zA-Z0-9._-]{1,62}[a-zA-Z0-9]" value={username} onChange={(event) => setUsername(event.target.value.toLowerCase())} />
              {usernameError && <p className="form-error" role="alert">{usernameError}</p>}
              {usernameSuccess && <p className="form-success" role="status">{usernameSuccess}</p>}
              <button className="button button-outline" type="submit" disabled={usernameSaving || !username}>{usernameSaving ? "Enregistrement…" : "Modifier le nom d’utilisateur"}</button>
            </form>
            <form className="account-security-form" onSubmit={changePassword}>
              <h3>Modifier le mot de passe</h3>
              <label className="field-label" htmlFor="current-account-password">Mot de passe actuel</label>
              <input id="current-account-password" type="password" autoComplete="current-password" required value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} />
              <label className="field-label" htmlFor="new-account-password">Nouveau mot de passe</label>
              <input id="new-account-password" type="password" autoComplete="new-password" required minLength={12} maxLength={256} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} />
              <label className="field-label" htmlFor="confirm-account-password">Confirmer le nouveau mot de passe</label>
              <input id="confirm-account-password" type="password" autoComplete="new-password" required minLength={12} maxLength={256} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
              {passwordError && <p className="form-error" role="alert">{passwordError}</p>}
              {passwordSuccess && <p className="form-success" role="status">{passwordSuccess}</p>}
              <button className="button button-primary" type="submit" disabled={passwordSaving || !currentPassword || !newPassword || !confirmPassword}>{passwordSaving ? "Enregistrement…" : "Modifier le mot de passe"}</button>
            </form>
          </>}
    </section>
  );
}

function LoginScreen({
  onDemo,
  onLogin,
}: {
  onDemo: () => void;
  onLogin: (identifier: string, username: string, password: string) => Promise<void>;
}) {
  const [mode, setMode] = useState<"welcome" | "login" | "register">("welcome");
  const [email, setEmail] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);
  const [regions, setRegions] = useState<Region[]>([]);
  const [assemblies, setAssemblies] = useState<Assembly[]>([]);
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState("");
  const [regionId, setRegionId] = useState("");
  const [assemblyId, setAssemblyId] = useState("");

  function showRegistration() {
    setError("");
    setSuccess("");
    if (!regions.length) setOptionsLoading(true);
    setMode("register");
  }

  useEffect(() => {
    if (mode !== "register" || regions.length) return;
    let active = true;
    fetch("/api/registration/options", { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error ?? "Impossible de charger les régions et assemblées.");
        if (active) {
          setRegions(payload.regions);
          setAssemblies(payload.assemblies);
        }
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Impossible de charger les régions et assemblées.");
      })
      .finally(() => {
        if (active) setOptionsLoading(false);
      });
    return () => { active = false; };
  }, [mode, regions.length]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setBusy(true);
    try {
      if (mode === "login") {
        await onLogin(identifier, username, password);
      } else {
        const response = await fetch("/api/registration", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ firstName, lastName, birthDate, email, phone, role, regionId, assemblyId }),
        });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error ?? "Impossible d’envoyer la demande.");
        setSuccess("Votre demande a été envoyée. L’administrateur doit la valider avant la création de votre compte. Vos identifiants vous seront communiqués après approbation.");
      }
    } catch (reason) {
      const code = typeof reason === "object" && reason !== null && "code" in reason
        ? String(reason.code)
        : "";
      if (mode === "login" && ["auth/configuration-not-found", "auth/operation-not-allowed"].includes(code)) {
        setError("Firebase Authentication n’est pas activé pour ce projet. Dans Firebase Console, ouvrez Authentication, démarrez le service et activez le fournisseur « E-mail/Mot de passe ».");
      } else {
        setError(reason instanceof Error ? reason.message : "Connexion impossible.");
      }
    } finally {
      setBusy(false);
    }
  }

  const selectedAssemblies = assemblies.filter((assembly) => !regionId || assembly.region_id === regionId);
  function chooseRegistrationAssembly(selectedAssemblyId: string) {
    const selectedAssembly = assemblies.find((assembly) => assembly.id === selectedAssemblyId);
    setAssemblyId(selectedAssemblyId);
    if (selectedAssembly) setRegionId(selectedAssembly.region_id);
  }
  const roleLabels: Record<string, string> = {
    regional_pastor: "Pasteur régional",
    treasurer: "Trésorier / Trésorière",
    pastor: "Pasteur local",
    cac: "Commissaire aux comptes",
    movement_leader: "Responsable de mouvement",
    secretary: "Secrétaire (ancien rôle)",
  };

  return (
    <div className="login-shell">
      <section className="login-intro">
        <div className="brand-lockup">
          <BrandMark inverse />
          <div className="brand-copy"><strong>EPM Life</strong><small>Gestion des assemblées</small></div>
        </div>
        <div className="login-message">
          <span className="eyebrow eyebrow-light">OBISSANCE . SERVICE . AMOUR</span>
          <h1>Missionnaire,<br /><span>servons Christ le Seigneur.</span></h1>
          <p>Les cultes, les présences et la trésorerie de votre assemblée, réunis dans un espace simple et sécurisé.</p>
        </div>
        <div className="login-traits">
          <span><ShieldCheck size={18} /> Accès réservé aux responsables</span>
          <span><Wallet size={18} /> Suivi clair des ressources</span>
          <span><UsersRound size={18} /> Une assemblée connectée</span>
        </div>
        <small className="login-footer">EPM Life · Version pilote · Côte d’Ivoire</small>
      </section>
      <section className="login-panel">
        <div className="login-form">
          <BrandMark />
          {mode !== "welcome" && (
            <div className="auth-tabs" role="tablist" aria-label="Accès à EPM Life">
              <button type="button" role="tab" aria-selected={mode === "login"} className={mode === "login" ? "auth-tab active" : "auth-tab"} onClick={() => { setError(""); setSuccess(""); setMode("login"); }}>Se connecter</button>
              <button type="button" role="tab" aria-selected={mode === "register"} className={mode === "register" ? "auth-tab active" : "auth-tab"} onClick={showRegistration}>S’inscrire</button>
            </div>
          )}
          {mode === "welcome" ? (
            <div className="auth-welcome">
              <span className="eyebrow">ESPACE RESPONSABLES</span>
              <h2>Bienvenue sur EPM Life</h2>
              <p className="muted">Connectez-vous ou demandez la création d’un compte pour accéder aux outils de votre assemblée.</p>
              <button className="button button-primary login-submit" type="button" onClick={() => setMode("login")}>Se connecter <ArrowRight size={17} /></button>
              <button className="button button-outline login-demo" type="button" onClick={showRegistration}>S’inscrire <ArrowRight size={17} /></button>
              {demoEnabled && <button className="button button-outline login-demo" type="button" onClick={onDemo}>Explorer la démo <ArrowRight size={16} /></button>}
              <p className="login-help">Les inscriptions sont vérifiées par l’administrateur avant l’ouverture des comptes.</p>
            </div>
          ) : (
            <form className="auth-form" onSubmit={submit}>
              <span className="eyebrow">{mode === "login" ? "ESPACE RESPONSABLES" : "DEMANDE D’ACCÈS"}</span>
              <h2>{mode === "login" ? "Bon retour parmi nous" : "Créer une demande d’inscription"}</h2>
              <p className="muted">{mode === "login" ? "Connectez-vous pour accéder à votre assemblée." : "Complétez vos informations. L’administrateur validera votre demande."}</p>
              {mode === "register" && (
                <div className="registration-grid">
                  <label className="registration-field"><span className="field-label">Prénom</span><input autoComplete="given-name" required minLength={2} maxLength={80} value={firstName} onChange={(event) => setFirstName(event.target.value)} /></label>
                  <label className="registration-field"><span className="field-label">Nom</span><input autoComplete="family-name" required minLength={2} maxLength={80} value={lastName} onChange={(event) => setLastName(event.target.value)} /></label>
                  <label className="registration-field"><span className="field-label">Date de naissance</span><input type="date" required max={new Date().toISOString().slice(0, 10)} value={birthDate} onChange={(event) => setBirthDate(event.target.value)} /></label>
                  <label className="registration-field"><span className="field-label">Téléphone</span><input type="tel" autoComplete="tel" required minLength={7} maxLength={30} value={phone} onChange={(event) => setPhone(event.target.value)} /></label>
                  <label className="registration-field registration-field-wide"><span className="field-label">Adresse e-mail</span><input type="email" autoComplete="email" required maxLength={254} placeholder="nom@epm.ci" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
                  <label className="registration-field registration-field-wide"><span className="field-label">Poste / rôle demandé</span><select required value={role} onChange={(event) => setRole(event.target.value)}><option value="">Choisir un rôle</option>{Object.entries(roleLabels).filter(([value]) => value !== "secretary").map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select><small>Le rôle administrateur est attribué uniquement par l’administration.</small></label>
                  <label className="registration-field"><span className="field-label">Région</span><select required value={regionId} onChange={(event) => { setRegionId(event.target.value); setAssemblyId(""); }} disabled={optionsLoading}><option value="">{optionsLoading ? "Chargement…" : "Choisir une région"}</option>{regions.map((region) => <option key={region.id} value={region.id}>{region.name}</option>)}</select></label>
                  <label className="registration-field"><span className="field-label">Assemblée</span><select required value={assemblyId} onChange={(event) => chooseRegistrationAssembly(event.target.value)} disabled={optionsLoading || !assemblies.length}><option value="">{assemblies.length ? "Choisir une assemblée" : "Aucune assemblée disponible"}</option>{selectedAssemblies.map((assembly) => <option key={assembly.id} value={assembly.id}>{assembly.name}</option>)}</select></label>
                </div>
              )}
              {mode === "login" && (
                <>
                  <label className="field-label" htmlFor="identifier">Identifiant</label>
                  <input id="identifier" autoComplete="off" required placeholder="Ex. EPM-4A82F10C" value={identifier} onChange={(event) => setIdentifier(event.target.value)} />
                  <label className="field-label" htmlFor="username">Nom d’utilisateur</label>
                  <input id="username" autoComplete="username" required placeholder="Votre nom d’utilisateur" value={username} onChange={(event) => setUsername(event.target.value)} />
                  <label className="field-label" htmlFor="password">Mot de passe</label>
                  <div className="password-input-wrap">
                    <input id="password" type={showPassword ? "text" : "password"} autoComplete="current-password" required placeholder="Votre mot de passe" value={password} onChange={(event) => setPassword(event.target.value)} />
                    <button
                      className="password-toggle"
                      type="button"
                      aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                      aria-pressed={showPassword}
                      title={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                      onClick={() => setShowPassword((visible) => !visible)}
                    >
                      {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                    </button>
                  </div>
                </>
              )}
              {error && <p className="form-error" role="alert">{error}</p>}
              {success && <p className="form-success" role="status">{success}</p>}
              {mode === "login" && !hasFirebaseConfig && <p className="login-help">Configurez Firebase dans <code>.env.local</code> pour activer les comptes réels.</p>}
              <button className="button button-primary login-submit" type="submit" disabled={busy || (mode === "login" && !hasFirebaseConfig) || (mode === "register" && optionsLoading)}>
                {busy ? "Veuillez patienter…" : mode === "login" ? "Se connecter" : "Envoyer ma demande"} <ArrowRight size={17} />
              </button>
              {mode === "login" && <p className="login-help">Après validation de l’inscription, utilisez l’identifiant, le nom d’utilisateur et le mot de passe transmis par l’administrateur.</p>}
            </form>
          )}
        </div>
      </section>
    </div>
  );
}

function AppShell({
  view,
  setView,
  tab,
  setTab,
  mobileMenu,
  setMobileMenu,
  onLogout,
  onComingSoon,
  accountName,
  accountRole,
  assemblyName,
  assemblies,
  selectedAssemblyId,
  onAssemblyChange,
  onAssemblyOptionsRefresh,
  canSelectAssembly,
  requiresAssemblySelection,
  user,
  role,
  isAdmin,
  isTreasuryOnly,
  demo,
  expenses,
  theme,
  onThemeToggle,
  children,
}: {
  view: View;
  setView: (view: View) => void;
  tab: TreasuryTab;
  setTab: (tab: TreasuryTab) => void;
  mobileMenu: boolean;
  setMobileMenu: (open: boolean) => void;
  onLogout: () => void;
  onComingSoon: () => void;
  accountName: string;
  accountRole: string;
  assemblyName: string;
  assemblies: Assembly[];
  selectedAssemblyId: string;
  onAssemblyChange: (assemblyId: string) => void;
  onAssemblyOptionsRefresh: () => void;
  canSelectAssembly: boolean;
  requiresAssemblySelection: boolean;
  user: User | null;
  role: AppRole | null;
  isAdmin: boolean;
  isTreasuryOnly: boolean;
  demo: boolean;
  expenses: Expense[];
  theme: Theme;
  onThemeToggle: () => void;
  children: ReactNode;
}) {
  const [programmingOpen, setProgrammingOpen] = useState(true);
  const [referenceDataOpen, setReferenceDataOpen] = useState(true);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notificationLoading, setNotificationLoading] = useState(false);
  const [notificationError, setNotificationError] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const notificationMenuRef = useRef<HTMLDivElement>(null);
  const searchMenuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const canAccessReferenceData = demo || isAdmin;
  const searchItems = useMemo(() => {
    const items: Array<{ label: string; section: string; keywords: string; view: View; tab?: TreasuryTab }> = [
      { label: "Feuille de caisse", section: "Trésorerie", keywords: "dîmes offrandes contributions quêtes", view: "treasury", tab: "caisse" },
      { label: "Dépenses", section: "Trésorerie", keywords: "factures validation paiement justificatifs", view: "treasury", tab: "expenses" },
      { label: "Clôture mensuelle", section: "Trésorerie", keywords: "transfert réception verrouillage", view: "treasury", tab: "closure" },
    ];
    if (!isTreasuryOnly) {
      items.push(
        { label: "Tableau de bord", section: "Assemblée", keywords: "accueil résumé", view: "dashboard" },
        { label: "Cultes programmés", section: "Programmation", keywords: "cultes présences effectifs", view: "services" },
        { label: "Activités programmées", section: "Programmation", keywords: "calendrier activités événements", view: "activities" },
        { label: "Statistiques", section: "Analyse", keywords: "rapports évolution mensuelle", view: "statistics" },
      );
    }
    if (isAdmin) items.push({ label: "Demandes d’inscription", section: "Administration", keywords: "utilisateurs validation compte", view: "admin" });
    if (canAccessReferenceData && !isTreasuryOnly) {
      items.push(
        { label: "Utilisateurs", section: "Données de référence", keywords: "comptes rôles", view: "reference-users" },
        { label: "Assemblées", section: "Données de référence", keywords: "régions églises", view: "reference-assemblies" },
      );
    }
    return items;
  }, [canAccessReferenceData, isAdmin, isTreasuryOnly]);
  const normalizedSearch = searchQuery.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const matchingSearchItems = useMemo(() => {
    if (!normalizedSearch) return [];
    return searchItems.filter((item) =>
      `${item.label} ${item.section} ${item.keywords}`
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
        .includes(normalizedSearch),
    ).slice(0, 8);
  }, [normalizedSearch, searchItems]);

  useEffect(() => {
    function handlePointerDown(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (!accountMenuRef.current?.contains(target)) setAccountMenuOpen(false);
      if (!notificationMenuRef.current?.contains(target)) setNotificationsOpen(false);
      if (!searchMenuRef.current?.contains(target)) setSearchOpen(false);
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setAccountMenuOpen(false);
        setNotificationsOpen(false);
        setSearchOpen(false);
        setProfileOpen(false);
        setSettingsOpen(false);
      }
    }
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  function navigate(next: View) {
    if (isTreasuryOnly && next !== "treasury") return;
    if (!canAccessReferenceData && (next === "reference-users" || next === "reference-assemblies")) return;
    setView(next);
    setMobileMenu(false);
    if (next === "reference-users" || next === "reference-assemblies") setReferenceDataOpen(true);
  }

  const refreshNotifications = useCallback(async () => {
    setNotificationError("");
    if (demo) {
      setNotifications(expenses
        .filter((expense) => expense.status === "À valider" || (role === "treasurer" && expense.status === "Validée"))
        .map((expense) => ({
          id: `demo-${expense.id}`,
          title: expense.status === "Validée" ? "Dépense validée à payer" : "Dépense à valider",
          message: `${expense.category} · ${expense.amount.toLocaleString("fr-FR")} FCFA · ${expense.beneficiary}`,
          createdAt: expense.date,
          destination: "expenses" as const,
        })));
      return;
    }
    if (!user) return;
    setNotificationLoading(true);
    try {
      const response = await authedFetch(user, "/api/notifications");
      const payload = await response.json() as { notifications?: NotificationItem[]; error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Impossible de charger les notifications.");
      setNotifications(payload.notifications ?? []);
    } catch (error) {
      setNotificationError(error instanceof Error ? error.message : "Impossible de charger les notifications.");
    } finally {
      setNotificationLoading(false);
    }
  }, [demo, expenses, role, user]);

  useEffect(() => {
    if (!demo && !user) return;
    const refresh = () => { void refreshNotifications(); };
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    refresh();
    const intervalId = window.setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [demo, refreshNotifications, user]);

  function toggleNotifications() {
    const shouldOpen = !notificationsOpen;
    setNotificationsOpen(shouldOpen);
    setAccountMenuOpen(false);
    setSearchOpen(false);
    if (shouldOpen) void refreshNotifications();
  }

  function openNotification(destination: NotificationItem["destination"]) {
    setNotificationsOpen(false);
    if (destination === "admin") navigate("admin");
    else {
      setTab(destination === "closure" ? "closure" : "expenses");
      navigate("treasury");
    }
  }

  function openSearchResult(item: (typeof searchItems)[number]) {
    setSearchQuery("");
    setSearchOpen(false);
    if (item.tab) setTab(item.tab);
    navigate(item.view);
  }

  return (
    <div className="app-shell" data-theme={theme}>
      {mobileMenu && <button className="sidebar-backdrop" aria-label="Fermer le menu" onClick={() => setMobileMenu(false)} />}
      <aside className={`sidebar${mobileMenu ? " sidebar-open" : ""}`}>
        <div className="sidebar-brand">
          <BrandMark inverse />
          <div className="brand-copy"><strong>EPM Life</strong><small>{assemblyName}</small></div>
          <button className="icon-button mobile-close" onClick={() => setMobileMenu(false)} aria-label="Fermer le menu"><X size={20} /></button>
        </div>
        {!isTreasuryOnly && <div className="side-label">ESPACE ASSEMBLÉE</div>}
        {!isTreasuryOnly && <button className={`nav-link${view === "dashboard" ? " active" : ""}`} onClick={() => navigate("dashboard")}><LayoutDashboard size={19} /> Tableau de bord</button>}
        {!isTreasuryOnly && isAdmin && <><div className="side-label side-group">ADMINISTRATION</div><button className={`nav-link${view === "admin" ? " active" : ""}`} onClick={() => navigate("admin")}><UsersRound size={19} /> Demandes d’inscription</button></>}
        {!isTreasuryOnly && <>
          <div className="side-label side-group">PROGRAMMATION</div>
          <button className="nav-link" aria-expanded={programmingOpen} onClick={() => setProgrammingOpen((open) => !open)}><CalendarDays size={19} /> Programmation <ChevronDown className={`nav-chevron${programmingOpen ? " nav-chevron-open" : ""}`} size={16} /></button>
          {programmingOpen && <div className="nav-submenu">
            <button className={`nav-sub-link${view === "activities" ? " active" : ""}`} onClick={() => navigate("activities")}><CalendarDays size={16} /> Activités programmées</button>
            <button className={`nav-sub-link${view === "services" ? " active" : ""}`} onClick={() => navigate("services")}><UsersRound size={16} /> Cultes enregistrés</button>
          </div>}
        </>}
        {!isTreasuryOnly && canAccessReferenceData && <>
          <button className={`nav-link${view === "reference-users" || view === "reference-assemblies" ? " active" : ""}`} aria-expanded={referenceDataOpen} onClick={() => setReferenceDataOpen((open) => !open)}><Database size={19} /> Données de référence <ChevronDown className={`nav-chevron${referenceDataOpen ? " nav-chevron-open" : ""}`} size={16} /></button>
          {referenceDataOpen && <div className="nav-submenu">
            <button className={`nav-sub-link${view === "reference-users" ? " active" : ""}`} onClick={() => navigate("reference-users")}><UsersRound size={16} /> Utilisateurs</button>
            <button className={`nav-sub-link${view === "reference-assemblies" ? " active" : ""}`} onClick={() => navigate("reference-assemblies")}><Building2 size={16} /> Assemblées</button>
          </div>}
        </>}
        {!isTreasuryOnly && <button className={`nav-link${view === "statistics" ? " active" : ""}`} onClick={() => navigate("statistics")}><ChartNoAxesColumn size={19} /> Statistiques</button>}
        <div className="side-label side-group">TRÉSORERIE</div>
        <button className={`nav-link${view === "treasury" && tab === "caisse" ? " active" : ""}`} onClick={() => { navigate("treasury"); setTab("caisse"); }}><Wallet size={19} /> Feuille de caisse</button>
        <button className={`nav-link${view === "treasury" && tab === "expenses" ? " active" : ""}`} onClick={() => { navigate("treasury"); setTab("expenses"); }}><FileCheck2 size={19} /> Dépenses <span className="nav-count">2</span></button>
        <button className={`nav-link${view === "treasury" && tab === "closure" ? " active" : ""}`} onClick={() => { navigate("treasury"); setTab("closure"); }}><ArrowDownToLine size={19} /> Clôture mensuelle</button>
        {!isTreasuryOnly && <><div className="side-label side-group">VIE DE L’ASSEMBLÉE</div>
        <button className="nav-link nav-link-future" onClick={onComingSoon}><UsersRound size={19} /> Membres et familles <span>À venir</span></button></>}
        <div className="sidebar-bottom">
          <div className="status-card"><span className="status-dot" /><span><b>Vos données sont à jour</b><small>{demo ? "Mode démonstration" : "Connexion sécurisée"}</small></span></div>
          <button className="account-row" onClick={onLogout}>
            <span className="avatar">{accountName.slice(0, 2).toUpperCase()}</span><span className="account-name"><b>{accountName}</b><small>{accountRole}</small></span><LogOut size={17} />
          </button>
        </div>
      </aside>
      <section className="workspace">
        <header className="topbar">
          <div className="topbar-left">
            <button className="icon-button mobile-menu-button" onClick={() => setMobileMenu(true)} aria-label="Ouvrir le menu"><Menu size={21} /></button>
            <span className="breadcrumb-root">EPM Life</span><ChevronRight size={16} className="breadcrumb-chevron" />
            <span className="breadcrumb-current">{view === "dashboard" ? "Tableau de bord" : view === "services" ? "Cultes et présences" : view === "activities" ? "Calendrier des activités" : view === "admin" ? "Demandes d’inscription" : view === "reference-users" ? "Données de référence / Utilisateurs" : view === "reference-assemblies" ? "Données de référence / Assemblées" : view === "statistics" ? "Statistiques" : tab === "caisse" ? "Feuille de caisse" : tab === "expenses" ? "Dépenses" : "Clôture mensuelle"}</span>
          </div>
          <div className="topbar-tools">
            {canSelectAssembly && <label className="assembly-switch">
              <Building2 size={16} aria-hidden="true" />
              <select aria-label="Choisir l’assemblée à consulter" value={selectedAssemblyId} onFocus={onAssemblyOptionsRefresh} onChange={(event) => onAssemblyChange(event.target.value)}>
                <option value="">Choisir une assemblée</option>
                {assemblies.map((assembly) => <option value={assembly.id} key={assembly.id}>{assembly.name}{assembly.region ? ` · ${assembly.region}` : ""}</option>)}
              </select>
            </label>}
            <div className="network-pill"><span /> En ligne</div>
            <div className="topbar-search-anchor" ref={searchMenuRef}>
              <div className="topbar-search" onClick={() => searchInputRef.current?.focus()}>
                <Search size={17} />
                <input
                  ref={searchInputRef}
                  type="search"
                  aria-label="Rechercher une page ou une fonctionnalité"
                  role="combobox"
                  aria-autocomplete="list"
                  aria-haspopup="listbox"
                  aria-expanded={searchOpen}
                  aria-controls="app-search-results"
                  placeholder="Rechercher…"
                  value={searchQuery}
                  onFocus={() => setSearchOpen(true)}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") setSearchOpen(false);
                    if (event.key === "Enter" && matchingSearchItems[0]) openSearchResult(matchingSearchItems[0]);
                  }}
                />
              </div>
              {searchOpen && <div className="search-results" id="app-search-results" role="listbox" aria-label="Résultats de recherche">
                {matchingSearchItems.length > 0
                  ? matchingSearchItems.map((item) => <button key={`${item.view}-${item.tab ?? "page"}`} role="option" aria-selected="false" onClick={() => openSearchResult(item)}><span><b>{item.label}</b><small>{item.section}</small></span><ArrowRight size={16} /></button>)
                  : <p>{normalizedSearch ? "Aucune fonctionnalité trouvée." : "Saisissez un module, par exemple « dépenses »."}</p>}
              </div>}
            </div>
            <button className="icon-button theme-toggle" aria-label={theme === "dark" ? "Passer au thème clair" : "Passer au thème sombre"} title={theme === "dark" ? "Thème clair" : "Thème sombre"} onClick={onThemeToggle}>{theme === "dark" ? <Sun size={19} /> : <Moon size={19} />}</button>
            <div className="header-menu-anchor" ref={notificationMenuRef}>
              <button className="icon-button notification-button" aria-label="Notifications" aria-expanded={notificationsOpen} onClick={() => void toggleNotifications()}><Bell size={19} />{notifications.length > 0 && <i />}</button>
              {notificationsOpen && <section className="header-popover notifications-popover" aria-label="Notifications">
                <div className="header-popover-title"><strong>Notifications</strong><span>{notifications.length}</span></div>
                {notificationLoading ? <p className="popover-message" role="status">Chargement des notifications…</p>
                  : notificationError ? <p className="popover-error" role="alert">{notificationError}</p>
                    : notifications.length === 0 ? <p className="popover-message">Vous n’avez aucune notification à traiter.</p>
                      : <div className="notification-list">{notifications.map((item) => <button className="notification-item" key={item.id} onClick={() => openNotification(item.destination)}><i /><span><b>{item.title}</b><small>{item.message}</small></span></button>)}</div>}
              </section>}
            </div>
            <span className="topbar-divider" />
            <div className="header-menu-anchor account-menu-anchor" ref={accountMenuRef}>
              <button className="account-compact" aria-expanded={accountMenuOpen} aria-haspopup="menu" onClick={() => { setAccountMenuOpen((open) => !open); setNotificationsOpen(false); setSearchOpen(false); }}><span className="avatar avatar-small">{accountName.slice(0, 2).toUpperCase()}</span><span>{accountName}</span><ChevronDown size={15} /></button>
              {accountMenuOpen && <div className="header-popover account-popover" role="menu">
                <strong className="account-popover-name">{accountName}</strong>
                <button role="menuitem" onClick={() => { setAccountMenuOpen(false); setProfileOpen(true); }}><UserRound size={17} /> Profil</button>
                <button role="menuitem" onClick={() => { setAccountMenuOpen(false); setSettingsOpen(true); }}><Settings size={17} /> Paramètres</button>
                <button className="account-logout" role="menuitem" onClick={() => { setAccountMenuOpen(false); onLogout(); }}><LogOut size={17} /> Déconnexion</button>
              </div>}
            </div>
          </div>
        </header>
        <main className="main-content">
          {demo && <div className="demo-banner"><CircleAlert size={16} /><span>Vous consultez des données fictives. Les opérations de cette démo ne sont pas enregistrées.</span><button onClick={onLogout}>Fermer</button></div>}
          {requiresAssemblySelection && !selectedAssemblyId && !["admin", "reference-users", "reference-assemblies"].includes(view)
            ? <section className="panel assembly-picker-empty"><span className="eyebrow">CONSULTATION MULTI-ASSEMBLÉES</span><h1>Choisissez une assemblée</h1><p>Sélectionnez une assemblée dans la barre supérieure pour consulter ses cultes, ses activités, sa trésorerie et ses statistiques.</p></section>
            : children}
          <footer className="page-footer"><span>EPM Life · Gestion des assemblées</span><span>Version pilote · 2026</span></footer>
        </main>
      </section>
      {profileOpen && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setProfileOpen(false); }}><section className="modal-card account-dialog" role="dialog" aria-modal="true" aria-labelledby="profile-title"><div className="modal-head"><div><span className="eyebrow">MON COMPTE</span><h2 id="profile-title">Profil utilisateur</h2></div><button className="icon-button" aria-label="Fermer" onClick={() => setProfileOpen(false)}><X size={20} /></button></div><div className="account-profile-grid"><span>Nom complet</span><b>{accountName}</b><span>Adresse e-mail</span><b>{user?.email ?? (demo ? "Mode démonstration" : "Non renseignée")}</b><span>Rôle</span><b>{accountRole}</b><span>Assemblée</span><b>{assemblyName}</b></div><AccountSecurity user={user} demo={demo} /></section></div>}
      {settingsOpen && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSettingsOpen(false); }}><section className="modal-card account-dialog" role="dialog" aria-modal="true" aria-labelledby="settings-title"><div className="modal-head"><div><span className="eyebrow">PRÉFÉRENCES</span><h2 id="settings-title">Paramètres</h2></div><button className="icon-button" aria-label="Fermer" onClick={() => setSettingsOpen(false)}><X size={20} /></button></div><div className="setting-row"><span><b>Apparence</b><small>Choisissez le thème de l’application.</small></span><button className="button button-outline" onClick={onThemeToggle}>{theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}{theme === "dark" ? "Thème clair" : "Thème sombre"}</button></div></section></div>}
    </div>
  );
}

function StatCard({
  title,
  value,
  note,
  icon,
  tone,
}: {
  title: string;
  value: string;
  note: string;
  icon: ReactNode;
  tone: "blue" | "red" | "navy" | "green";
}) {
  return (
    <article className="stat-card">
      <div className={`stat-icon ${tone}`}>{icon}</div>
      <p>{title}</p>
      <strong>{value}</strong>
      <small>{note}</small>
    </article>
  );
}

function Dashboard({
  entries,
  expenses,
  services,
  attendance,
  summary,
  displayName,
  assemblyName,
  assemblyRegion,
  canManageTreasury,
  goTreasury,
  goServices,
}: {
  entries: Entry[];
  expenses: Expense[];
  services: Service[];
  attendance: number[];
  summary: DashboardData | null;
  displayName: string;
  assemblyName: string;
  assemblyRegion: string;
  canManageTreasury: boolean;
  goTreasury: (tab: TreasuryTab) => void;
  goServices: () => void;
}) {
  const revenue = summary?.monthlyRevenue ?? entries.reduce((sum, item) => sum + item.amount, 0);
  const toTransfer = summary?.toTransfer ?? entries.filter((item) => item.destination === "Trésorerie générale").reduce((sum, item) => sum + item.amount, 0);
  const pending = summary?.pendingExpenses ?? expenses.filter((item) => item.status === "À valider").length;
  const chartAttendance = attendance.length ? attendance : categories.map((category) => summary?.attendanceByCategory[category] ?? 0);
  const totalAttendance = summary?.latestAttendance ?? [0, 1, 2, 3, 5].reduce((sum, index) => sum + (chartAttendance[index] ?? 0), 0);
  const bars = [46, 61, 54, 72, 64, 88, 75, 96, 70, 82, 91, 68];
  return (
    <>
      <div className="page-heading heading-with-action">
        <div><span className="eyebrow">{assemblyName.toLocaleUpperCase("fr")} · {assemblyRegion.toLocaleUpperCase("fr")}</span><h1>Tableau de bord</h1><p>Bonjour {displayName}, voici le résumé de {assemblyName}.</p></div>
        {canManageTreasury && <button className="button button-primary" onClick={() => goTreasury("caisse")}><Plus size={17} /> Nouvelle opération</button>}
      </div>
      <div className="stat-grid">
        <StatCard title="Présents dimanche" value={`${totalAttendance}`} note="+18 par rapport à la moyenne" icon={<UsersRound size={20} />} tone="blue" />
        <StatCard title="Dîmes et offrandes du mois" value={formatAmount(revenue)} note="Toutes rubriques confondues" icon={<Wallet size={20} />} tone="green" />
        <StatCard title={canManageTreasury ? "Dépenses à valider" : "Dépenses en attente"} value={`${pending}`} note={summary ? `${formatAmount(summary.monthlyExpenses)} payés ce mois` : "Dont 1 validation renforcée"} icon={<FileCheck2 size={20} />} tone="red" />
        <StatCard title="À transférer" value={formatAmount(toTransfer)} note="Dîmes et offrandes du dimanche" icon={<ArrowDownToLine size={20} />} tone="navy" />
      </div>
      <div className="dashboard-grid">
        <section className="panel trend-panel">
          <div className="panel-heading"><div><h2>Activité de l’assemblée</h2><p>Présences, dîmes et offrandes · 12 dernières semaines</p></div><button className="select-button">Cette année <ChevronDown size={15} /></button></div>
          <div className="chart-legend"><span><i className="legend-blue" /> Présence au culte</span><span><i className="legend-red" /> Dîmes et offrandes (milliers FCFA)</span></div>
          <div className="trend-chart" aria-label="Graphique des présences, dîmes et offrandes">
            <div className="chart-y-labels"><span>400</span><span>300</span><span>200</span><span>100</span><span>0</span></div>
            <div className="chart-area">
              <div className="chart-grid-lines"><i /><i /><i /><i /><i /></div>
              <div className="chart-bars">{bars.map((height, index) => <div className="bar-pair" key={index}><i style={{ height: `${height}%` }} /><b style={{ height: `${Math.min(96, height * 0.72 + (index % 3) * 7)}%` }} /></div>)}</div>
              <div className="chart-x-labels"><span>Sep.</span><span>Oct.</span><span>Nov.</span><span>Déc.</span></div>
            </div>
          </div>
        </section>
        <section className="panel actions-panel">
          <div className="panel-heading"><div><h2>{canManageTreasury ? "À traiter" : "Suivi de l’assemblée"}</h2><p>Les prochaines étapes de votre assemblée</p></div><span className="urgent-badge">{pending + 2}</span></div>
          <button className="action-row" onClick={() => goTreasury("expenses")}><span className="action-icon action-red"><FileCheck2 size={18} /></span><span><b>{pending} dépenses {canManageTreasury ? "à valider" : "en attente"}</b><small>Dont 1 supérieure à 50 000 F</small></span><ArrowRight size={17} /></button>
          <button className="action-row" onClick={() => goTreasury("closure")}><span className="action-icon action-blue"><ArrowDownToLine size={18} /></span><span><b>Clôture de novembre</b><small>En attente de validation du pasteur</small></span><ArrowRight size={17} /></button>
          <button className="action-row" onClick={goServices}><span className="action-icon action-green"><UsersRound size={18} /></span><span><b>3 écarts de pointage</b><small>À arbitrer entre familles et mouvements</small></span><ArrowRight size={17} /></button>
          <button className="action-row" onClick={goServices}><span className="action-icon action-gold"><CalendarDays size={18} /></span><span><b>Prochain culte dimanche</b><small>6 décembre · Culte d’ensemble</small></span><ArrowRight size={17} /></button>
        </section>
      </div>
      <div className="dashboard-grid lower-grid">
        <section className="panel attendance-panel">
          <div className="panel-heading"><div><h2>Présents le 29 novembre</h2><p>Effectifs saisis par l’assemblée · {totalAttendance} personnes</p></div><button className="text-button" onClick={goServices}>Voir les présences <ArrowRight size={15} /></button></div>
          <div className="attendance-bars">{categories.map((category, index) => <div className="attendance-row" key={category}><span>{category}</span><div className="progress-track"><i className={index === 5 ? "progress-fill red-fill" : "progress-fill"} style={{ width: `${Math.max(8, (chartAttendance[index] / Math.max(1, ...chartAttendance)) * 100)}%` }} /></div><b>{chartAttendance[index]}</b></div>)}</div>
        </section>
        <section className="panel services-panel">
          <div className="panel-heading"><div><h2>Prochains cultes</h2><p>Les rendez-vous de la semaine</p></div><button className="icon-button small-icon" onClick={goServices} aria-label="Voir le calendrier"><ArrowRight size={17} /></button></div>
          {services.slice(0, 3).map((service) => <div className="service-mini" key={service.id}><span className="calendar-tile"><CalendarDays size={17} /></span><span><b>{service.designation ?? service.type}</b><small>{formatDate(service.date)} · {service.preacher}</small></span><ChevronRight size={16} /></div>)}
        </section>
      </div>
    </>
  );
}

function Treasury({
  tab,
  setTab,
  entries,
  setEntries,
  expenses,
  setExpenses,
  demo,
  user,
  assemblyId,
  assemblyName,
  role,
  notify,
}: {
  tab: TreasuryTab;
  setTab: (tab: TreasuryTab) => void;
  entries: Entry[];
  setEntries: (entries: Entry[]) => void;
  expenses: Expense[];
  setExpenses: (expenses: Expense[]) => void;
  demo: boolean;
  user: User | null;
  assemblyId: string;
  assemblyName: string;
  role: AppRole | null;
  notify: (message: string) => void;
}) {
  const [entryModal, setEntryModal] = useState(false);
  const [editingEntry, setEditingEntry] = useState<Entry | null>(null);
  const [expenseModal, setExpenseModal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [entryAmount, setEntryAmount] = useState("");
  const [entryCategory, setEntryCategory] = useState("Quêtes des dimanches");
  const [entryDate, setEntryDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [entryMethod, setEntryMethod] = useState("Espèces");
  const [expenseAmount, setExpenseAmount] = useState("");
  const [expenseCategory, setExpenseCategory] = useState("Électricité");
  const [expenseBeneficiary, setExpenseBeneficiary] = useState("");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [otherLabel, setOtherLabel] = useState("");
  const currentMonth = new Date().toISOString().slice(0, 7);
  const [selectedMonth, setSelectedMonth] = useState(() => demo ? "2026-11" : currentMonth);
  const [closureMonth, setClosureMonth] = useState(() => demo ? "2026-11-01" : `${currentMonth}-01`);
  const [closureStep, setClosureStep] = useState(0);
  const monthlyEntries = useMemo(() => entries.filter((entry) => dateKeyFromDisplay(entry.date).slice(0, 7) === selectedMonth), [entries, selectedMonth]);
  const monthlyExpenses = useMemo(() => expenses.filter((expense) => dateKeyFromDisplay(expense.date).slice(0, 7) === selectedMonth), [expenses, selectedMonth]);
  const monthOptions = useMemo(() => {
    const options = Array.from({ length: 18 }, (_, offset) => {
      const date = new Date(`${currentMonth}-01T12:00:00`);
      date.setMonth(date.getMonth() - offset);
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    });
    return [...new Set([...options, selectedMonth])].sort((a, b) => b.localeCompare(a));
  }, [currentMonth, selectedMonth]);
  const selectedMonthEnd = `${selectedMonth}-${String(new Date(Number(selectedMonth.slice(0, 4)), Number(selectedMonth.slice(5, 7)), 0).getDate()).padStart(2, "0")}`;
  const total = monthlyEntries.reduce((sum, item) => sum + item.amount, 0);
  const sundayTotal = monthlyEntries.filter((entry) => entryRegisterKind(entry) === "sunday").reduce((sum, entry) => sum + entry.amount, 0);
  const wednesdayTotal = monthlyEntries.filter((entry) => entryRegisterKind(entry) === "wednesday").reduce((sum, entry) => sum + entry.amount, 0);
  const fridayTotal = monthlyEntries.filter((entry) => entryRegisterKind(entry) === "friday").reduce((sum, entry) => sum + entry.amount, 0);
  const envelopeTotal = monthlyEntries.filter((entry) => entryRegisterKind(entry) === "envelopes").reduce((sum, entry) => sum + entry.amount, 0);
  const evangelizationTotal = monthlyEntries.filter((entry) => entryRegisterKind(entry) === "evangelization").reduce((sum, entry) => sum + entry.amount, 0);
  const tithesTotal = monthlyEntries.filter((entry) => entryRegisterKind(entry) === "tithes").reduce((sum, entry) => sum + entry.amount, 0);
  const otherIncomeTotal = monthlyEntries.filter((entry) => entryRegisterKind(entry) === "other").reduce((sum, entry) => sum + entry.amount, 0);
  const paidMonthlyExpenses = monthlyExpenses.filter((expense) => expense.status === "Payée");
  const paidExpensesTotal = paidMonthlyExpenses.reduce((sum, expense) => sum + expense.amount, 0);
  const quetesTotal = sundayTotal + wednesdayTotal + fridayTotal;
  const mainRegisterTotal = total - wednesdayTotal - fridayTotal;
  const localIncome = monthlyEntries.filter((entry) => entry.destination === "Caisse locale").reduce((sum, entry) => sum + entry.amount, 0);
  const localPaidExpenses = paidMonthlyExpenses.filter((expense) => expense.scope !== "nationale").reduce((sum, expense) => sum + expense.amount, 0);
  const quetesBalance = quetesTotal - localPaidExpenses;
  const cashBalance = localIncome - localPaidExpenses;
  const orderedEntries = [...monthlyEntries].sort((a, b) => dateKeyFromDisplay(a.date).localeCompare(dateKeyFromDisplay(b.date)));
  const dailyRows = new Map<string, { sunday: number; envelopes: number; evangelization: number; tithes: number; other: number }>();
  for (const entry of orderedEntries) {
    const date = dateKeyFromDisplay(entry.date);
    const kind = entryRegisterKind(entry, date);
    if (!date || kind === "wednesday" || kind === "friday") continue;
    const row = dailyRows.get(date) ?? { sunday: 0, envelopes: 0, evangelization: 0, tithes: 0, other: 0 };
    if (kind === "sunday") row.sunday += entry.amount;
    else if (kind === "envelopes") row.envelopes += entry.amount;
    else if (kind === "evangelization") row.evangelization += entry.amount;
    else if (kind === "tithes") row.tithes += entry.amount;
    else row.other += entry.amount;
    dailyRows.set(date, row);
  }
  const dailyRegisterRows = [...dailyRows.entries()].sort(([a], [b]) => a.localeCompare(b));
  const weeklyQuetes = orderedEntries.filter((entry) => ["wednesday", "friday"].includes(entryRegisterKind(entry)));
  const canCreateTreasuryRecords = demo || role === "treasurer" || role === "pastor";
  const canReviewExpenses = demo || role === "pastor" || role === "cac";
  const canPayExpenses = demo || role === "treasurer";
  const canProgressClosure = demo
    || ((closureStep === 0 || closureStep === 1 || closureStep === 3 || closureStep === 4) && role === "treasurer")
    || ((closureStep === 2 || closureStep === 5) && role === "pastor");
  const closureMonthLabel = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" }).format(new Date(`${closureMonth}T12:00:00`));

  function chooseMonth(month: string) {
    setSelectedMonth(month);
    setClosureMonth(`${month}-01`);
  }

  function openNewEntry() {
    setEditingEntry(null);
    setEntryAmount("");
    setEntryDate(firstDateForCategory(selectedMonth, entryCategory));
    setEntryModal(true);
  }

  function openEditEntry(entry: Entry) {
    setEditingEntry(entry);
    setEntryAmount(String(entry.amount));
    setEntryCategory(entry.label);
    setEntryDate(dateKeyFromDisplay(entry.date));
    setEntryMethod(entry.method);
    setEntryModal(true);
  }

  useEffect(() => {
    if (demo || !user || tab !== "closure") return;
    let active = true;
    authedFetch(user, `/api/treasury/closures?assemblyId=${encodeURIComponent(assemblyId)}`)
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error ?? "Impossible de charger la clôture.");
        if (!active) return;
        const closure = payload.closures.find((item: { month: string }) => item.month.slice(0, 7) === closureMonth.slice(0, 7));
        if (!closure) {
          setClosureStep(0);
          return;
        }
        const stageByStatus: Record<string, number> = {
          préparée: 1,
          validée_trésorière: 2,
          validée_pasteur: 3,
          transférée: 4,
          reçue: 5,
          verrouillée: 6,
        };
        setClosureStep(stageByStatus[closure.status] ?? 0);
      })
      .catch((error: unknown) => {
        if (active) notify(error instanceof Error ? error.message : "Impossible de charger la clôture.");
      });
    return () => { active = false; };
  }, [demo, user, tab, assemblyId, closureMonth, notify]);

  async function submitEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = Number(entryAmount);
    if (!amount || amount < 1) {
      notify("Saisissez un montant supérieur à zéro.");
      return;
    }
    if (entryDate.slice(0, 7) !== selectedMonth) {
      notify("La date doit se trouver dans le mois sélectionné.");
      return;
    }
    const weekday = new Date(`${entryDate}T12:00:00`).getDay();
    const requiredWeekday: Record<string, number> = {
      "Quêtes des dimanches": 0,
      "Quêtes du mercredi": 3,
      "Quêtes du vendredi": 5,
    };
    if (entryCategory in requiredWeekday && weekday !== requiredWeekday[entryCategory]) {
      const expectedDay = entryCategory === "Quêtes des dimanches" ? "un dimanche"
        : entryCategory === "Quêtes du mercredi" ? "un mercredi" : "un vendredi";
      notify(`La date choisie doit être ${expectedDay}.`);
      return;
    }
    setBusy(true);
    try {
      const date = entryDate;
      if (!demo && user) {
        if (editingEntry && !editingEntry.apiId) {
          throw new Error("Cette écriture ne peut pas être modifiée car son identifiant est manquant.");
        }
        const response = await authedFetch(user, "/api/treasury/entries", {
          method: editingEntry ? "PATCH" : "POST",
          body: JSON.stringify({
            ...(editingEntry ? { entryId: editingEntry.apiId } : {}),
            entryDate: date,
            category: entryCategory,
            origin: editingEntry?.type ?? "Culte",
            amount,
            paymentMethod: entryMethod,
          }),
        });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error ?? "Impossible d’enregistrer la dîme ou l’offrande.");
        const savedEntry: Entry = {
          id: payload.entry.reference || editingEntry?.id || "",
          apiId: payload.entry.id ?? editingEntry?.apiId,
          date: formatDate(date),
          label: entryCategory,
          type: editingEntry?.type ?? "Culte",
          method: entryMethod,
          amount,
          destination: payload.entry.destination,
        };
        setEntries(editingEntry
          ? entries.map((item) => item.id === editingEntry.id ? savedEntry : item)
          : [savedEntry, ...entries]);
      } else {
        const destination = entryDestination(entryCategory, date);
        const savedEntry: Entry = {
          ...(editingEntry ?? { id: `REC-${Date.now()}`, type: "Culte" }),
          date: formatDate(date),
          label: entryCategory,
          method: entryMethod,
          amount,
          destination,
        };
        setEntries(editingEntry
          ? entries.map((item) => item.id === editingEntry.id ? savedEntry : item)
          : [savedEntry, ...entries]);
      }
      setEntryModal(false);
      setEntryAmount("");
      setEditingEntry(null);
      notify(editingEntry ? "Dîme ou offrande modifiée." : "Dîme ou offrande enregistrée.");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Impossible d’enregistrer la dîme ou l’offrande.");
    } finally {
      setBusy(false);
    }
  }

  async function addExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = Number(expenseAmount);
    if (!amount || !expenseBeneficiary.trim() || !receiptFile) {
      notify("Renseignez le montant, le bénéficiaire et ajoutez une pièce justificative.");
      return;
    }
    if (expenseCategory === "Autre" && !otherLabel.trim()) {
      notify("Le libellé est obligatoire pour la catégorie « Autre ».");
      return;
    }
    setBusy(true);
    try {
      const date = new Date().toISOString().slice(0, 10);
      if (!demo && user) {
        const idToken = await user.getIdToken();
        const receiptUrl = await uploadReceipt(receiptFile, idToken);
        const response = await authedFetch(user, "/api/treasury/expenses", {
          method: "POST",
          body: JSON.stringify({
            expenseDate: date,
            scope: "locale",
            category: expenseCategory,
            label: expenseCategory === "Autre" ? otherLabel : expenseCategory,
            beneficiary: expenseBeneficiary,
            amount,
            receiptUrl,
          }),
        });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error ?? "Impossible de soumettre la dépense.");
        setExpenses([{
          id: `DEP-${payload.expense.id.slice(0, 8).toUpperCase()}`,
          apiId: payload.expense.id,
          date: formatDate(date),
          label: expenseCategory === "Autre" ? otherLabel : `Facture ${expenseCategory.toLowerCase()}`,
          category: expenseCategory,
          beneficiary: expenseBeneficiary,
          amount,
          scope: "locale",
          status: "À valider",
          receipt: payload.expense.receipt_url,
        }, ...expenses]);
      } else {
        setExpenses([{
          id: `DEP-${Date.now()}`,
          date: formatDate(date),
          label: expenseCategory === "Autre" ? otherLabel : `Facture ${expenseCategory.toLowerCase()}`,
          category: expenseCategory,
          beneficiary: expenseBeneficiary,
          amount,
          scope: "locale",
          status: "À valider",
          receipt: receiptFile.name,
        }, ...expenses]);
      }
      setExpenseModal(false);
      setExpenseAmount("");
      setExpenseBeneficiary("");
      setReceiptFile(null);
      notify("Dépense soumise pour validation.");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Impossible de soumettre la dépense.");
    } finally {
      setBusy(false);
    }
  }

  async function updateExpense(expense: Expense, action: "approve" | "reject" | "pay") {
    let updatedStatus: Expense["status"] = action === "approve" ? "Validée" : action === "reject" ? "Rejetée" : "Payée";
    let firstApproval = expense.firstApproval;
    if (!demo && user) {
      const response = await authedFetch(user, `/api/treasury/expenses/${expense.apiId ?? expense.id}`, {
        method: "PATCH",
        body: JSON.stringify({ action, reason: action === "reject" ? "À compléter" : undefined }),
      });
      const payload = await response.json();
      if (!response.ok) {
        notify(payload.error ?? "Action impossible.");
        return;
      }
      if (payload.expense.status === "soumise") {
        firstApproval = true;
        updatedStatus = "À valider";
      }
    }
    setExpenses(expenses.map((item) => item.id === expense.id
      ? { ...item, status: updatedStatus, firstApproval }
      : item));
    notify(action === "approve" && firstApproval && updatedStatus === "À valider"
      ? "Première validation enregistrée. Une seconde validation par une autre personne est requise."
      : action === "approve" ? "Dépense validée." : action === "pay" ? "Paiement enregistré." : "Dépense rejetée.");
  }

  async function progressClosure() {
    const actions = ["prepare", "approve_treasurer", "approve_pastor", "transfer", "receive", "lock"] as const;
    const action = actions[Math.min(closureStep, actions.length - 1)];
    if (!demo && user) {
      const response = await authedFetch(user, "/api/treasury/closures", {
        method: "POST",
        body: JSON.stringify({
          month: closureMonth,
          action,
          ...(action === "transfer" ? { transferMethod: "Virement", transferReference: "TRF-2026-11-001" } : {}),
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        notify(payload.error ?? "Étape de clôture impossible.");
        return;
      }
    }
    setClosureStep(Math.min(6, closureStep + 1));
    notify(closureStep === 5 ? "Mois verrouillé. La clôture est terminée." : "Étape de clôture enregistrée.");
  }

  function renderWeeklyRegister(kind: "wednesday" | "friday", title: string) {
    const records = weeklyQuetes.filter((entry) => entryRegisterKind(entry) === kind);
    const weeklyTotal = records.reduce((sum, entry) => sum + entry.amount, 0);
    return (
      <section className="panel treasury-weekday-register">
        <div className="panel-heading"><div><h2>{title}</h2><p>Dates et montants consignés pour le mois</p></div><strong>{formatAmount(weeklyTotal)}</strong></div>
        <div className="table-scroll"><table><thead><tr><th>Les dates</th><th className="align-right">Les montants</th></tr></thead><tbody>
          {records.map((entry) => <tr key={entry.id}><td>{entry.date}</td><td className="align-right amount-cell">{formatAmount(entry.amount)}</td></tr>)}
          {records.length === 0 && <tr><td colSpan={2} className="treasury-empty-row">Aucune quête enregistrée.</td></tr>}
        </tbody><tfoot><tr><td>Montant total des quêtes</td><td className="align-right">{formatAmount(weeklyTotal)}</td></tr></tfoot></table></div>
      </section>
    );
  }

  return (
    <>
      <div className="page-heading heading-with-action">
        <div><span className="eyebrow">GESTION FINANCIÈRE · {assemblyName.toLocaleUpperCase("fr")}</span><h1>Trésorerie</h1><p>Suivez les dîmes, les offrandes, les dépenses et la clôture de votre assemblée.</p></div>
        <div className="treasury-heading-actions">
          <label className="treasury-month-control"><CalendarDays size={16} /><select aria-label="Mois de trésorerie" value={selectedMonth} onChange={(event) => chooseMonth(event.target.value)}>{monthOptions.map((month) => <option value={month} key={month}>{monthLabel(month)}</option>)}</select><ChevronDown size={15} /></label>
          {canCreateTreasuryRecords && tab === "caisse" && <button className="button button-primary" onClick={openNewEntry}><Plus size={17} /> Saisir une contribution</button>}
          {canCreateTreasuryRecords && tab === "expenses" && <button className="button button-primary" onClick={() => setExpenseModal(true)}><Plus size={17} /> Nouvelle dépense</button>}
        </div>
      </div>
      {(role === "admin" || role === "regional_pastor") && <div className="info-note"><ShieldCheck size={17} /><span>Accès en consultation : vous pouvez suivre les opérations de cette assemblée, mais pas les créer ni les modifier. Les validations restent attribuées aux rôles concernés.</span></div>}
      <div className="module-tabs">
        <button className={tab === "caisse" ? "selected" : ""} onClick={() => setTab("caisse")}><Wallet size={17} /> Dîmes et offrandes</button>
        <button className={tab === "expenses" ? "selected" : ""} onClick={() => setTab("expenses")}><FileCheck2 size={17} /> Dépenses <span className="tab-pill">{expenses.filter((item) => item.status === "À valider").length}</span></button>
        <button className={tab === "closure" ? "selected" : ""} onClick={() => setTab("closure")}><ArrowDownToLine size={17} /> Clôture mensuelle</button>
      </div>
      {tab === "caisse" && (
        <>
          <div className="mini-stat-grid treasury-summary-grid">
            <div className="mini-stat"><span>Total des dîmes et offrandes</span><b>{formatAmount(total)}</b><small>{monthLabel(selectedMonth)}</small></div>
            <div className="mini-stat"><span>Total des quêtes</span><b>{formatAmount(quetesTotal)}</b><small>Dimanches, mercredis et vendredis</small></div>
            <div className="mini-stat"><span>Enveloppes des contributions</span><b>{formatAmount(envelopeTotal)}</b><small>{monthLabel(selectedMonth)}</small></div>
            <div className="mini-stat"><span>Offrandes d’évangélisation</span><b>{formatAmount(evangelizationTotal)}</b><small>Dîmes : {formatAmount(tithesTotal)}</small></div>
          </div>
          <section className="panel table-panel treasury-ledger-panel">
            <div className="panel-heading table-heading"><div><span className="eyebrow">{monthLabel(selectedMonth).toUpperCase()}</span><h2>Registre des contributions financières</h2><p>Quêtes des dimanches, enveloppes, évangélisation et dîmes.</p></div></div>
            <div className="table-scroll"><table className="treasury-ledger-table"><thead><tr><th>Les dates</th><th className="align-right">Quêtes des dimanches</th><th className="align-right">Enveloppes des contributions</th><th className="align-right">Offrandes d’évangélisation</th><th className="align-right">Dîmes</th><th className="align-right">Autres</th><th className="align-right">Total du jour</th></tr></thead><tbody>
              {dailyRegisterRows.map(([date, row]) => {
                const dayTotal = row.sunday + row.envelopes + row.evangelization + row.tithes + row.other;
                return <tr key={date}><td>{formatDate(date)}</td><td className="align-right">{formatAmount(row.sunday)}</td><td className="align-right">{formatAmount(row.envelopes)}</td><td className="align-right">{formatAmount(row.evangelization)}</td><td className="align-right">{formatAmount(row.tithes)}</td><td className="align-right">{formatAmount(row.other)}</td><td className="align-right amount-cell">{formatAmount(dayTotal)}</td></tr>;
              })}
              {dailyRegisterRows.length === 0 && <tr><td colSpan={7} className="treasury-empty-row">Aucune contribution enregistrée pour ce mois.</td></tr>}
            </tbody><tfoot><tr><td>Totaux mensuels</td><td className="align-right">{formatAmount(sundayTotal)}</td><td className="align-right">{formatAmount(envelopeTotal)}</td><td className="align-right">{formatAmount(evangelizationTotal)}</td><td className="align-right">{formatAmount(tithesTotal)}</td><td className="align-right">{formatAmount(otherIncomeTotal)}</td><td className="align-right">{formatAmount(mainRegisterTotal)}</td></tr></tfoot></table></div>
            <div className="treasury-ledger-note"><span>Quêtes dominicales + enveloppes des contributions</span><strong>{formatAmount(sundayTotal + envelopeTotal)}</strong><span>Quêtes en semaine (mercredi + vendredi)</span><strong>{formatAmount(wednesdayTotal + fridayTotal)}</strong></div>
          </section>
          {canCreateTreasuryRecords && <section className="panel table-panel">
            <div className="panel-heading table-heading"><div><h2>Saisies détaillées du mois</h2><p>Modifiez une écriture tant que le mois concerné n’est pas verrouillé.</p></div></div>
            <div className="table-scroll"><table><thead><tr><th>Date</th><th>Rubrique</th><th>Mode de paiement</th><th className="align-right">Montant</th><th>Action</th></tr></thead><tbody>
              {monthlyEntries.map((entry) => <tr key={entry.id}><td>{entry.date}</td><td>{entry.label}</td><td>{entry.method}</td><td className="align-right amount-cell">{formatAmount(entry.amount)}</td><td><button className="text-button" onClick={() => openEditEntry(entry)}>Modifier</button></td></tr>)}
              {monthlyEntries.length === 0 && <tr><td colSpan={5} className="treasury-empty-row">Aucune saisie à modifier pour ce mois.</td></tr>}
            </tbody></table></div>
          </section>}
          <div className="treasury-weekly-grid">{renderWeeklyRegister("wednesday", "Registre des quêtes du mercredi")}{renderWeeklyRegister("friday", "Registre des quêtes du vendredi")}</div>
          <section className="panel treasury-balances">
            <div className="panel-heading"><div><span className="eyebrow">SITUATION DU MOIS</span><h2>Récapitulatif de caisse</h2><p>Les dépenses en attente ou validées ne sont pas déduites des soldes.</p></div></div>
            <div className="treasury-balance-grid">
              <article><span>Dépenses totales payées</span><strong>{formatAmount(paidExpensesTotal)}</strong></article>
              <article><span>Le reste des quêtes</span><strong>{formatAmount(quetesBalance)}</strong><small>Quêtes des dimanches et de semaine − dépenses locales payées</small></article>
              <article><span>Les fonds en caisse</span><strong>{formatAmount(cashBalance)}</strong><small>Entrées affectées à la caisse locale − dépenses locales payées</small></article>
            </div>
          </section>
          <section className="panel table-panel treasury-expense-register">
            <div className="panel-heading table-heading"><div><h2>La liste des dépenses du mois</h2><p>{monthLabel(selectedMonth)} · Les dépenses payées sont déduites du solde.</p></div></div>
            <div className="table-scroll"><table><thead><tr><th>Date</th><th>Libellé de la dépense</th><th>Bénéficiaire</th><th>Statut</th><th className="align-right">Les montants</th></tr></thead><tbody>
              {monthlyExpenses.map((expense) => <tr key={expense.id}><td>{expense.date}</td><td>{expense.label}</td><td>{expense.beneficiary}</td><td><span className={`status-tag ${expense.status === "À valider" ? "status-pending" : expense.status === "Validée" ? "status-approved" : expense.status === "Payée" ? "status-paid" : "status-rejected"}`}>{expense.status}</span></td><td className="align-right amount-cell">{formatAmount(expense.amount)}</td></tr>)}
              {monthlyExpenses.length === 0 && <tr><td colSpan={5} className="treasury-empty-row">Aucune dépense enregistrée pour ce mois.</td></tr>}
            </tbody><tfoot><tr><td colSpan={4}>Les dépenses totales payées</td><td className="align-right">{formatAmount(paidExpensesTotal)}</td></tr></tfoot></table></div>
          </section>
          <div className="info-note"><CircleAlert size={17} /><span>Les quêtes des dimanches et les dîmes sont dirigées vers la trésorerie générale. Les quêtes du mercredi et du vendredi restent en caisse locale. Les autres destinations sont à confirmer lors de la clôture.</span></div>
        </>
      )}
      {tab === "expenses" && (
        <>
          <div className="mini-stat-grid">
            <div className="mini-stat"><span>En attente de validation</span><b>{monthlyExpenses.filter((item) => item.status === "À valider").length}</b><small>{monthLabel(selectedMonth)}</small></div>
            <div className="mini-stat"><span>À payer</span><b>{monthlyExpenses.filter((item) => item.status === "Validée").length}</b><small>Dépenses validées</small></div>
            <div className="mini-stat"><span>Dépenses payées</span><b>{formatAmount(paidExpensesTotal)}</b><small>{monthLabel(selectedMonth)}</small></div>
            <div className="mini-stat"><span>Validation renforcée</span><b className="red-text">{monthlyExpenses.filter((item) => item.status === "À valider" && item.amount >= 50000).length}</b><small>Seuil ≥ 50 000 F</small></div>
          </div>
          <section className="panel table-panel">
            <div className="panel-heading table-heading"><div><h2>Suivi des dépenses</h2><p>Pièce justificative obligatoire avant validation · {monthLabel(selectedMonth)}.</p></div></div>
            <div className="table-scroll"><table><thead><tr><th>Référence / Date</th><th>Catégorie</th><th>Bénéficiaire</th><th>Justificatif</th><th>Statut</th><th className="align-right">Montant</th>{(canReviewExpenses || canPayExpenses) && <th>Action</th>}</tr></thead><tbody>
              {monthlyExpenses.map((item) => <tr key={item.id}><td><b>{item.id}</b><small className="cell-sub">{item.date}</small></td><td>{item.label}</td><td>{item.beneficiary}</td><td>{item.receipt?.startsWith("https://") ? <a className="text-button" href={item.receipt} target="_blank" rel="noopener noreferrer">Voir la pièce</a> : item.receipt || <span className="muted">—</span>}</td><td><span className={`status-tag ${item.status === "À valider" ? "status-pending" : item.status === "Validée" ? "status-approved" : item.status === "Payée" ? "status-paid" : "status-rejected"}`}>{item.status === "À valider" ? <Clock3 size={13} /> : item.status === "Rejetée" ? <CircleAlert size={13} /> : <CircleCheck size={13} />}{item.status}</span>{item.amount >= 50000 && item.status === "À valider" && <small className="cell-sub red-text">{item.firstApproval ? "1/2 validations reçues" : "2 validations requises"}</small>}</td><td className="align-right amount-cell">{formatAmount(item.amount)}</td>{(canReviewExpenses || canPayExpenses) && <td>{item.status === "À valider" && canReviewExpenses ? <div className="inline-actions"><button className="text-button" onClick={() => updateExpense(item, "approve")}>Valider</button><button className="text-button text-danger" onClick={() => updateExpense(item, "reject")}>Rejeter</button></div> : item.status === "Validée" && canPayExpenses ? <button className="text-button" onClick={() => updateExpense(item, "pay")}>Enregistrer le paiement</button> : <span className="muted">—</span>}</td>}</tr>)}
              {monthlyExpenses.length === 0 && <tr><td colSpan={canReviewExpenses || canPayExpenses ? 7 : 6} className="treasury-empty-row">Aucune dépense enregistrée pour ce mois.</td></tr>}
            </tbody></table></div>
          </section>
          <div className="info-note"><ShieldCheck size={17} /><span>La personne ayant saisi une dépense ne peut pas la valider. Toute dépense à partir de 50 000 FCFA nécessite une validation supplémentaire.</span></div>
        </>
      )}
      {tab === "closure" && (
        <div className="closure-layout">
          <section className="panel closure-panel">
            <div className="panel-heading"><div><span className="eyebrow">{closureMonthLabel.toUpperCase()}</span><h2>Clôture mensuelle</h2><p>Suivez les étapes avant le transfert à la trésorerie générale.</p></div><span className={`status-tag ${closureStep >= 6 ? "status-paid" : "status-pending"}`}>{closureStep >= 6 ? "Clôturée" : "En cours"}</span></div>
            <div className="closure-steps">{[
              ["Arrêté du mois", "Dîmes, offrandes et dépenses vérifiées"],
              ["Montant à transférer", "Dîmes et offrandes des dimanches"],
              ["Validation", "Trésorière puis pasteur principal"],
              ["Transfert enregistré", "Mode, référence et justificatif"],
              ["Réception confirmée", "Trésorerie générale"],
              ["Mois verrouillé", "Toute correction sera tracée le mois suivant"],
            ].map(([title, detail], index) => <div className={`closure-step${index < closureStep ? " step-done" : index === closureStep ? " step-current" : ""}`} key={title}><span className="step-number">{index < closureStep ? <Check size={15} /> : index + 1}</span><span><b>{title}</b><small>{detail}</small></span><span className="step-status">{index < closureStep ? "Terminé" : index === closureStep ? "À faire" : "En attente"}</span></div>)}</div>
            <div className="closure-footer"><span><CircleAlert size={16} /> Les écritures seront verrouillées après confirmation.</span>{canProgressClosure ? <button className="button button-primary" disabled={closureStep >= 6} onClick={progressClosure}>{closureStep === 0 ? "Arrêter le mois" : closureStep === 1 ? "Confirmer le montant" : closureStep === 2 ? "Valider la clôture" : closureStep === 3 ? "Enregistrer le transfert" : closureStep === 4 ? "Confirmer la réception" : closureStep === 5 ? "Verrouiller le mois" : "Clôture terminée"} <ArrowRight size={16} /></button> : <span className="muted">Consultation uniquement pour votre rôle.</span>}</div>
          </section>
          <aside className="panel transfer-card"><span className="transfer-icon"><ArrowDownToLine size={20} /></span><span className="eyebrow">TOTAL À TRANSFÉRER</span><strong>1 184 500 <small>F</small></strong><p>Dîmes et offrandes des cultes dominicaux du mois de novembre.</p><div className="transfer-line"><span>Dîmes et offrandes du mois</span><b>2 041 250 F</b></div><div className="transfer-line"><span>Part trésorerie générale</span><b>1 184 500 F</b></div><div className="transfer-line"><span>Retenues autorisées</span><b>0 F</b></div><div className="transfer-line transfer-total"><span>Montant à transférer</span><b>1 184 500 F</b></div><small className="muted">Les retenues sont à confirmer par l’EPM.</small></aside>
        </div>
      )}
      {entryModal && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setEntryModal(false); }}><form className="modal-card" onSubmit={submitEntry}><div className="modal-head"><div><span className="eyebrow">TRÉSORERIE · {monthLabel(selectedMonth).toUpperCase()}</span><h2>{editingEntry ? "Modifier la contribution" : "Nouvelle contribution"}</h2></div><button className="icon-button" type="button" aria-label="Fermer" onClick={() => setEntryModal(false)}><X size={20} /></button></div><p className="muted">Saisissez la date et la rubrique pour l’inscrire dans le registre mensuel correspondant.</p><label className="field-label" htmlFor="income-date">Date</label><input id="income-date" type="date" min={`${selectedMonth}-01`} max={selectedMonthEnd} required value={entryDate} onChange={(event) => setEntryDate(event.target.value)} /><label className="field-label" htmlFor="income-category">Registre / rubrique</label><select id="income-category" value={entryCategory} onChange={(event) => setEntryCategory(event.target.value)}>{treasuryIncomeCategories.map((item) => <option key={item}>{item}</option>)}</select><label className="field-label" htmlFor="income-amount">Montant (FCFA)</label><input id="income-amount" type="number" min="1" required value={entryAmount} onChange={(event) => setEntryAmount(event.target.value)} placeholder="Ex. 25000" /><label className="field-label" htmlFor="income-method">Mode de paiement</label><select id="income-method" value={entryMethod} onChange={(event) => setEntryMethod(event.target.value)}><option>Espèces</option><option>Virement</option><option>Mobile Money</option></select><div className="modal-actions"><button className="button button-outline" type="button" onClick={() => setEntryModal(false)}>Annuler</button><button className="button button-primary" type="submit" disabled={busy}>{busy ? "Enregistrement…" : editingEntry ? "Enregistrer les modifications" : "Enregistrer la contribution"}</button></div></form></div>}
      {expenseModal && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setExpenseModal(false); }}><form className="modal-card" onSubmit={addExpense}><div className="modal-head"><div><span className="eyebrow">TRÉSORERIE</span><h2>Nouvelle dépense</h2></div><button className="icon-button" type="button" aria-label="Fermer" onClick={() => setExpenseModal(false)}><X size={20} /></button></div><p className="muted">Ajoutez une pièce justificative pour envoyer la dépense en validation.</p><label className="field-label" htmlFor="expense-category">Catégorie</label><select id="expense-category" value={expenseCategory} onChange={(event) => setExpenseCategory(event.target.value)}><option>Électricité</option><option>Eau</option><option>Loyer</option><option>Autre</option></select>{expenseCategory === "Autre" && <><label className="field-label" htmlFor="expense-label">Libellé obligatoire</label><input id="expense-label" required value={otherLabel} onChange={(event) => setOtherLabel(event.target.value)} placeholder="Précisez la dépense" /></>}<label className="field-label" htmlFor="expense-beneficiary">Bénéficiaire</label><input id="expense-beneficiary" required value={expenseBeneficiary} onChange={(event) => setExpenseBeneficiary(event.target.value)} placeholder="Nom du fournisseur ou bénéficiaire" /><label className="field-label" htmlFor="expense-amount">Montant (FCFA)</label><input id="expense-amount" type="number" min="1" required value={expenseAmount} onChange={(event) => setExpenseAmount(event.target.value)} placeholder="Ex. 65000" /><label className="field-label" htmlFor="expense-receipt">Facture ou justificatif (image ou PDF, 8 Mo max.)</label><input id="expense-receipt" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" required onChange={(event) => setReceiptFile(event.target.files?.[0] ?? null)} /><div className="modal-actions"><button className="button button-outline" type="button" onClick={() => setExpenseModal(false)}>Annuler</button><button className="button button-primary" type="submit" disabled={busy}>{busy ? "Envoi…" : "Soumettre pour validation"}</button></div></form></div>}
    </>
  );
}

function Cults({
  services,
  setServices,
  setAttendance,
  demo,
  user,
  assemblyId,
  role,
  notify,
}: {
  services: Service[];
  setServices: (services: Service[]) => void;
  setAttendance: (counts: number[]) => void;
  demo: boolean;
  user: User | null;
  assemblyId: string;
  role: AppRole;
  notify: (message: string) => void;
}) {
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ServiceFormValues>(newServiceForm);
  const [counts, setCounts] = useState<AttendanceDetails>(() => {
    const initialCounts = newAttendanceDetails();
    initialCounts.Hommes = 64;
    initialCounts.Femmes = 98;
    initialCounts.Enfants = 72;
    initialCounts.Dirigeants = 12;
    initialCounts.Visiteurs = 25;
    return initialCounts;
  });
  const [selectedService, setSelectedService] = useState("CUL-041");
  const [serviceSearch, setServiceSearch] = useState("");
  const [serviceDateFilter, setServiceDateFilter] = useState("");
  const [serviceTypeFilter, setServiceTypeFilter] = useState("all");
  const [detailsOpenId, setDetailsOpenId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const selected = services.find((service) => service.id === selectedService) ?? services[0];
  const isYouthService = selected?.type === "Culte des jeunes";
  const attendanceTotal = (isYouthService
    ? counts["Jeunes hommes"] + counts["Jeunes filles"]
    : counts.Hommes + counts.Femmes) + counts.Enfants + counts.Visiteurs;
  const canManageServices = demo || ["pastor", "secretary"].includes(role);
  const isEveningMeeting = ["Mercredi soir", "Vendredi soir", "Veillée de prière", "Enseignement", "Réunion de prière"].includes(form.serviceType);
  const participantFields: AttendanceField[] = isYouthService ? ["Jeunes hommes", "Jeunes filles"] : ["Hommes", "Femmes"];
  const displayedFields: AttendanceField[] = [...participantFields, "Enfants", "Dirigeants", "Visiteurs", "Décisionnaires"];
  const selectedServiceId = selected?.id;
  const todayDate = (() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  })();
  const currentMonthServices = services.filter((service) => service.date.slice(0, 7) === todayDate.slice(0, 7));
  const upcomingServices = services.filter((service) => service.date >= todayDate);
  const normalizedSearch = serviceSearch.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const filteredServices = services.filter((service) => {
    const serviceText = [service.designation, service.type, service.preacher, service.directionLeader, formatDate(service.date), service.date]
      .filter(Boolean)
      .join(" ")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
    return (!normalizedSearch || serviceText.includes(normalizedSearch))
      && (!serviceDateFilter || service.date === serviceDateFilter)
      && (serviceTypeFilter === "all" || service.type === serviceTypeFilter);
  });

  useEffect(() => {
    if (demo || !user || !selectedServiceId) return;
    let active = true;
    authedFetch(user, `/api/cults/${selectedServiceId}/attendance?assemblyId=${encodeURIComponent(assemblyId)}`)
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error ?? "Impossible de charger les effectifs.");
        if (!active) return;
        const loaded = newAttendanceDetails();
        for (const item of payload.counts as { category: string; count: number }[]) {
          if (attendanceFields.includes(item.category as AttendanceField)) loaded[item.category as AttendanceField] = Number(item.count);
          else if (item.category === "Anciens") loaded.Dirigeants = Number(item.count);
          else if (item.category === "Autres") loaded.Visiteurs = Number(item.count);
        }
        setCounts(loaded);
        setAttendance([loaded.Hommes, loaded.Femmes, loaded["Jeunes hommes"] + loaded["Jeunes filles"], loaded.Enfants, loaded.Dirigeants, loaded.Visiteurs, loaded.Décisionnaires]);
      })
      .catch((error: unknown) => {
        if (active) notify(error instanceof Error ? error.message : "Impossible de charger les effectifs.");
      });
    return () => { active = false; };
  }, [demo, selectedServiceId, user, assemblyId, notify, setAttendance]);

  function openForm(service?: Service) {
    if (service) {
      setEditingId(service.id);
      setForm({
        ...newServiceForm(),
        serviceDate: service.date,
        serviceType: service.type,
        designation: service.designation ?? service.type,
        startTime: service.startTime ?? "08:00",
        endTime: service.endTime ?? "11:30",
        directionLeader: service.directionLeader ?? "",
        adorationLeader: service.adorationLeader ?? "",
        adorationReferences: service.adorationReferences ?? "",
        adorationContent: service.adorationContent ?? "",
        preacher: service.preacher === "À désigner" ? "" : service.preacher,
        sermonReferences: service.sermonReferences ?? "",
        sermonPoints: service.sermonPoints?.join("\n") ?? "",
        announcements: service.announcements ?? "",
        openingPrayerLeader: service.openingPrayerLeader ?? "",
        teachingLeader: service.teachingLeader ?? "",
        teachingContent: service.teachingContent ?? "",
        prayerLeader: service.prayerLeader ?? "",
        prayerTopics: service.prayerTopics?.join("\n") ?? "",
        offeringAmount: service.offeringAmount == null ? "" : String(service.offeringAmount),
      });
    } else {
      setEditingId(null);
      setForm(newServiceForm());
    }
    setShowForm(true);
  }

  function formPayload() {
    return {
      ...form,
      sermonPoints: form.sermonPoints.split("\n").map((item) => item.trim()).filter(Boolean),
      prayerTopics: form.prayerTopics.split("\n").map((item) => item.trim()).filter(Boolean),
      offeringAmount: form.offeringAmount ? Number(form.offeringAmount) : undefined,
    };
  }

  async function saveService(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    try {
      const body = formPayload();
      let id = editingId;
      if (!demo && user) {
        const response = await authedFetch(user, editingId ? `/api/cults?id=${encodeURIComponent(editingId)}` : "/api/cults", {
          method: editingId ? "PATCH" : "POST",
          body: JSON.stringify(body),
        });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error ?? "Impossible d’enregistrer la fiche du culte.");
        if (!editingId) id = payload.service.id;
      } else {
        id = editingId ?? `CUL-${Date.now()}`;
      }
      if (!id) throw new Error("La fiche n’a pas pu être identifiée.");
      const saved: Service = {
        id,
        date: form.serviceDate,
        type: form.serviceType,
        designation: form.designation,
        startTime: form.startTime,
        endTime: form.endTime,
        directionLeader: form.directionLeader,
        adorationLeader: form.adorationLeader,
        adorationReferences: form.adorationReferences,
        adorationContent: form.adorationContent,
        preacher: form.preacher || "À désigner",
        sermonReferences: form.sermonReferences,
        sermonPoints: body.sermonPoints,
        announcements: form.announcements,
        openingPrayerLeader: form.openingPrayerLeader,
        teachingLeader: form.teachingLeader,
        teachingContent: form.teachingContent,
        prayerLeader: form.prayerLeader,
        prayerTopics: body.prayerTopics,
        offeringAmount: body.offeringAmount ?? null,
        attendance: services.find((service) => service.id === id)?.attendance ?? 0,
      };
      setServices(editingId ? services.map((service) => service.id === id ? saved : service) : [saved, ...services]);
      setSelectedService(id);
      setShowForm(false);
      notify(editingId ? "Fiche du culte mise à jour." : "Culte programmé.");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Impossible d’enregistrer la fiche du culte.");
    } finally {
      setSaving(false);
    }
  }

  async function saveAttendance() {
    if (!selected) return;
    if (!demo && user) {
      const response = await authedFetch(user, `/api/cults/${selected.id}/attendance`, {
        method: "PUT",
        body: JSON.stringify({ counts: attendanceFields.map((category) => ({ category, count: counts[category] })) }),
      });
      const payload = await response.json();
      if (!response.ok) {
        notify(payload.error ?? "Impossible d’enregistrer les effectifs.");
        return;
      }
    }
    setServices(services.map((service) => service.id === selected.id ? { ...service, attendance: attendanceTotal } : service));
    setAttendance([counts.Hommes, counts.Femmes, counts["Jeunes hommes"] + counts["Jeunes filles"], counts.Enfants, counts.Dirigeants, counts.Visiteurs, counts.Décisionnaires]);
    notify("Effectifs du culte enregistrés.");
  }

  const setFormField = <K extends keyof ServiceFormValues>(field: K, value: ServiceFormValues[K]) => {
    setForm((current) => ({ ...current, [field]: value }));
  };
  const display = (value?: string | null) => value?.trim() || "À renseigner";
  const selectService = (service: Service) => {
    setSelectedService(service.id);
    if (demo) {
      const demoCounts = newAttendanceDetails();
      if (service.type === "Culte des jeunes") demoCounts["Jeunes hommes"] = service.attendance;
      else demoCounts.Hommes = service.attendance;
      setCounts(demoCounts);
      setAttendance([demoCounts.Hommes, demoCounts.Femmes, demoCounts["Jeunes hommes"] + demoCounts["Jeunes filles"], demoCounts.Enfants, demoCounts.Dirigeants, demoCounts.Visiteurs, demoCounts.Décisionnaires]);
    }
  };

  return (
    <>
      <div className="page-heading heading-with-action"><div><span className="eyebrow">VIE DE L’ASSEMBLÉE</span><h1>Cultes et présences</h1><p>Consultez les fiches de culte, leur déroulement et les effectifs.</p></div>{canManageServices && <button className="button button-primary" onClick={() => openForm()}><Plus size={17} /> Enregistrer un culte</button>}</div>
      <div className="mini-stat-grid service-summary-stats">
        <div className="mini-stat"><span>Cultes Enregistrés</span><b>{services.length}</b><small>Toutes les dates</small></div>
        <div className="mini-stat"><span>À venir</span><b>{upcomingServices.length}</b><small>À partir d’aujourd’hui</small></div>
        <div className="mini-stat"><span>Ce mois-ci</span><b>{currentMonthServices.length}</b><small>Fiches planifiées</small></div>
        <div className="mini-stat"><span>Participants enregistrés</span><b>{services.reduce((total, service) => total + service.attendance, 0).toLocaleString("fr-FR")}</b><small>Total des effectifs saisis</small></div>
      </div>
      <div className="service-layout">
        <section className="panel service-list-panel">
          <div className="panel-heading service-list-heading"><div><h2>Cultes enregistrés</h2><p>Consultez les fiches et retrouvez un culte par date ou type.</p></div></div>
          <div className="service-search-toolbar">
            <label className="service-search-input"><Search size={18} /><input aria-label="Rechercher un culte" placeholder="Rechercher par nom, prédicateur, type ou date…" value={serviceSearch} onChange={(event) => setServiceSearch(event.target.value)} /></label>
            <label className="service-filter-field"><span>Date</span><input aria-label="Filtrer par date" type="date" value={serviceDateFilter} onChange={(event) => setServiceDateFilter(event.target.value)} /></label>
            <label className="service-filter-field"><span>Type</span><select aria-label="Filtrer par type" value={serviceTypeFilter} onChange={(event) => setServiceTypeFilter(event.target.value)}><option value="all">Tous les types</option>{Array.from(new Set(services.map((service) => service.type))).sort().map((type) => <option key={type}>{type}</option>)}</select></label>
          </div>
          <div className="service-results-meta"><span><b>{filteredServices.length}</b> culte{filteredServices.length === 1 ? "" : "s"} affiché{filteredServices.length === 1 ? "" : "s"} sur {services.length}</span><span>Les résultats suivent les filtres sélectionnés.</span></div>
          <div className="service-card-list">{filteredServices.map((service) => {
            const isExpanded = detailsOpenId === service.id;
            const isUpcoming = service.date >= todayDate;
            return <article className={`service-inspection-card${selectedService === service.id ? " service-inspection-card-selected" : ""}`} key={service.id}>
              <div className="service-card-heading">
                <span className="service-card-icon"><CalendarDays size={21} /></span>
                <div className="service-card-title"><small>FICHE DE CULTE · {service.id.slice(0, 8).toUpperCase()}</small><h3>{service.designation ?? service.type}</h3><span>{service.preacher}</span></div>
                <div className="service-card-badges"><span className={`status-tag ${isUpcoming ? "status-pending" : "status-approved"}`}>{isUpcoming ? "Programmé" : "Terminé"}</span><span className="status-tag destination-neutral">{service.type}</span></div>
              </div>
              <div className="service-card-meta">
                <div><span>Type de culte</span><b>{service.type}</b></div>
                <div><span>Date et horaires</span><b>{formatDate(service.date)} · {service.startTime ?? "—"} – {service.endTime ?? "—"}</b></div>
                <div><span>Direction / prédication</span><b>{service.directionLeader || service.preacher}</b></div>
              </div>
              <div className="service-card-summary">
                <span>Références : {service.sermonReferences || service.adorationReferences || "À renseigner"}</span>
                <span>{service.attendance ? `${service.attendance} participants enregistrés` : "Effectifs à renseigner"}</span>
              </div>
              <div className="service-card-actions">
                <button className="text-button" onClick={() => { selectService(service); setDetailsOpenId(isExpanded ? null : service.id); }}>{isExpanded ? "Masquer les détails" : "Voir les détails"} <ChevronRight className={isExpanded ? "rotate-chevron" : ""} size={16} /></button>
                <span className="service-card-action-spacer" />
                <button className="text-button" onClick={() => selectService(service)}>Effectifs</button>
                {canManageServices && <button className="button button-outline button-compact" onClick={() => openForm(service)}><FileCheck2 size={15} /> Modifier</button>}
              </div>
              {isExpanded && <div className="service-expanded-details">
                <div><span>Direction du culte</span><b>{display(service.directionLeader)}</b></div>
                <div><span>Responsable de l’adoration</span><b>{display(service.adorationLeader)}</b></div>
                <div><span>Références et contenu d’adoration</span><b>{display(service.adorationReferences)} · {display(service.adorationContent)}</b></div>
                <div><span>Prédication / références</span><b>{display(service.preacher)} · {display(service.sermonReferences)}</b></div>
                <div><span>Points de prédication</span><b>{service.sermonPoints?.length ? service.sermonPoints.join(" · ") : "À renseigner"}</b></div>
                <div><span>Enseignement et responsables</span><b>{display(service.teachingLeader)} · {display(service.teachingContent)}</b></div>
                <div><span>Prière et sujets</span><b>{display(service.prayerLeader)} · {service.prayerTopics?.length ? service.prayerTopics.join(" · ") : "À renseigner"}</b></div>
                <div><span>Annonces</span><b>{display(service.announcements)}</b></div>
                <div><span>Offrande</span><b>{service.offeringAmount != null ? `${service.offeringAmount.toLocaleString("fr-FR")} FCFA` : "À renseigner"}</b></div>
              </div>}
            </article>;
          })}{!filteredServices.length && <div className="service-search-empty"><Search size={23} /><b>Aucun culte trouvé</b><span>Modifiez les filtres ou la recherche pour afficher d’autres cultes.</span></div>}</div>
        </section>
        <section className="panel attendance-editor">
          <div className="panel-heading"><div><span className="eyebrow">PRÉSENCES DU CULTE</span><h2>Effectifs par catégorie</h2><p>{selected?.designation ?? selected?.type} · {selected ? formatDate(selected.date) : ""}</p></div><span className="attendance-total">{attendanceTotal}<small>participants</small></span></div>
          <p className="attendance-hint">Le total des participants est calculé à partir des catégories d’âge du culte. Les dirigeants, visiteurs et décisionnaires sont renseignés séparément.</p>
          <div className="count-list">{displayedFields.map((category, index) => <label className="count-row" key={category}><span><span className={`category-dot category-dot-${index}`} />{category}</span><input aria-label={category} type="number" min="0" max="100000" value={counts[category]} disabled={!canManageServices} onChange={(event) => setCounts((current) => ({ ...current, [category]: Math.max(0, Number(event.target.value)) }))} /></label>)}</div>
          <div className="count-footer"><span><ShieldCheck size={15} /> Effectifs agrégés du culte</span>{canManageServices && <button className="button button-primary" onClick={saveAttendance}><Check size={16} /> Enregistrer les effectifs</button>}</div>
        </section>
      </div>
      <section className="panel discrepancies-panel"><div className="panel-heading"><div><h2>Pointages à arbitrer</h2><p>Les présences en désaccord sont exclues des statistiques jusqu’à leur arbitrage.</p></div><span className="urgent-badge">3</span></div><div className="discrepancy-row"><span className="discrepancy-avatar">AN</span><span><b>Aya N’Guessan</b><small>Famille Antioche : présente · Jeunesse : absente</small></span><span className="status-tag status-pending">À arbitrer</span><button className="text-button" onClick={() => notify("L’arbitrage nominatif sera disponible dans le prochain lot.")}>Examiner</button></div><div className="discrepancy-row"><span className="discrepancy-avatar">SK</span><span><b>Serge Konan</b><small>Famille Béthel : absent · Hommes : présent</small></span><span className="status-tag status-pending">À arbitrer</span><button className="text-button" onClick={() => notify("L’arbitrage nominatif sera disponible dans le prochain lot.")}>Examiner</button></div></section>
      {showForm && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowForm(false); }}><form className="modal-card service-form-modal" onSubmit={saveService} role="dialog" aria-modal="true" aria-labelledby="service-form-title">
        <div className="modal-head"><div><span className="eyebrow">FICHE DE CULTE</span><h2 id="service-form-title">{editingId ? "Modifier la fiche" : "Programmer un culte"}</h2><p className="muted service-form-intro">Renseignez la date, les horaires et les responsables du culte.</p></div><button className="icon-button" type="button" aria-label="Fermer" onClick={() => setShowForm(false)}><X size={20} /></button></div>
        <div className="service-form-grid">
          <label className="form-field"><span>Type de culte</span><select required value={form.serviceType} onChange={(event) => { setFormField("serviceType", event.target.value); setFormField("designation", event.target.value); }}>{["Culte d’ensemble", "Culte des parents", "Culte des jeunes", "Mercredi soir", "Vendredi soir", "Veillée de prière", "Enseignement", "Réunion de prière", "Sainte-Cène", "Spécial"].map((item) => <option key={item}>{item}</option>)}</select></label>
          <label className="form-field"><span>Désignation de la fiche</span><input required maxLength={120} value={form.designation} onChange={(event) => setFormField("designation", event.target.value)} placeholder="Ex. Culte des parents" /></label>
          <label className="form-field"><span>Date</span><input type="date" required value={form.serviceDate} onChange={(event) => setFormField("serviceDate", event.target.value)} /></label>
          <label className="form-field"><span>Heure de début</span><input type="time" required value={form.startTime} onChange={(event) => setFormField("startTime", event.target.value)} /></label>
          <label className="form-field"><span>Heure de fin</span><input type="time" required value={form.endTime} onChange={(event) => setFormField("endTime", event.target.value)} /></label>
          <label className="form-field"><span>Direction du culte</span><input maxLength={120} value={form.directionLeader} onChange={(event) => setFormField("directionLeader", event.target.value)} placeholder="Nom du responsable" /></label>
          {isEveningMeeting ? <>
            <label className="form-field"><span>Responsable de la prière d’ouverture</span><input maxLength={120} value={form.openingPrayerLeader} onChange={(event) => setFormField("openingPrayerLeader", event.target.value)} /></label>
            <label className="form-field"><span>Responsable de l’enseignement</span><input maxLength={120} value={form.teachingLeader} onChange={(event) => setFormField("teachingLeader", event.target.value)} /></label>
            <label className="form-field form-field-wide"><span>Enseignement / contenu</span><textarea rows={2} maxLength={2000} value={form.teachingContent} onChange={(event) => setFormField("teachingContent", event.target.value)} placeholder="Thème, déroulement ou contenu de l’enseignement" /></label>
            <label className="form-field"><span>Responsable de la prière</span><input maxLength={120} value={form.prayerLeader} onChange={(event) => setFormField("prayerLeader", event.target.value)} /></label>
            <label className="form-field"><span>Sujets de prière (un par ligne)</span><textarea rows={2} maxLength={2000} value={form.prayerTopics} onChange={(event) => setFormField("prayerTopics", event.target.value)} placeholder={"Familles\nÉglise et mission"} /></label>
            <label className="form-field"><span>Offrande recueillie (FCFA)</span><input type="number" min="0" step="1" value={form.offeringAmount} onChange={(event) => setFormField("offeringAmount", event.target.value)} placeholder="0" /></label>
          </> : <>
            <label className="form-field"><span>Responsable de l’adoration</span><input maxLength={120} value={form.adorationLeader} onChange={(event) => setFormField("adorationLeader", event.target.value)} /></label>
            <label className="form-field"><span>Références bibliques d’adoration</span><input maxLength={500} value={form.adorationReferences} onChange={(event) => setFormField("adorationReferences", event.target.value)} placeholder="Ex. Psaume 100" /></label>
            <label className="form-field form-field-wide"><span>Contenu / déroulement de l’adoration</span><textarea rows={2} maxLength={2000} value={form.adorationContent} onChange={(event) => setFormField("adorationContent", event.target.value)} /></label>
            <label className="form-field"><span>Prédicateur</span><input maxLength={120} value={form.preacher} onChange={(event) => setFormField("preacher", event.target.value)} placeholder="Nom de l’intervenant" /></label>
            <label className="form-field"><span>Références bibliques de la prédication</span><input maxLength={500} value={form.sermonReferences} onChange={(event) => setFormField("sermonReferences", event.target.value)} placeholder="Ex. Jean 15:1-8" /></label>
            <label className="form-field"><span>Points de prédication (un par ligne, 3 max.)</span><textarea rows={2} maxLength={1500} value={form.sermonPoints} onChange={(event) => setFormField("sermonPoints", event.target.value)} /></label>
          </>}
          <label className="form-field form-field-wide"><span>Annonces</span><textarea rows={2} maxLength={2000} value={form.announcements} onChange={(event) => setFormField("announcements", event.target.value)} placeholder="Informations et annonces à communiquer" /></label>
        </div>
        <div className="modal-actions"><button className="button button-outline" type="button" onClick={() => setShowForm(false)}>Annuler</button><button className="button button-primary" type="submit" disabled={saving}>{saving ? "Enregistrement…" : editingId ? "Enregistrer les modifications" : "Programmer le culte"}</button></div>
      </form></div>}
    </>
  );
}

function ActivityCalendar({
  events,
  setEvents,
  demo,
  user,
  role,
  notify,
}: {
  events: ActivityEvent[];
  setEvents: (events: ActivityEvent[]) => void;
  demo: boolean;
  user: User | null;
  role: AppRole;
  notify: (message: string) => void;
}) {
  const [showForm, setShowForm] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  });
  const [form, setForm] = useState<ActivityFormValues>(() => {
    const today = new Date();
    return {
      date: `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`,
      title: "",
      type: "Culte",
      color: "blue",
      startTime: "",
      details: "",
    };
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const canCreate = demo || ["pastor", "secretary"].includes(role);
  const [yearText, monthText] = selectedMonth.split("-");
  const year = Number(yearText);
  const monthIndex = Number(monthText) - 1;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const firstDayOffset = (new Date(year, monthIndex, 1).getDay() + 6) % 7;
  const totalCells = Math.ceil((firstDayOffset + daysInMonth) / 7) * 7;
  const monthDays = Array.from({ length: totalCells }, (_, index) => {
    const day = index - firstDayOffset + 1;
    return day > 0 && day <= daysInMonth ? day : null;
  });
  const monthEvents = events.filter((event) => event.date.startsWith(selectedMonth));
  const eventsByDay = new Map<number, ActivityEvent[]>();
  for (const event of monthEvents) {
    const day = Number(event.date.slice(8, 10));
    eventsByDay.set(day, [...(eventsByDay.get(day) ?? []), event]);
  }
  const monthTitle = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" }).format(new Date(year, monthIndex, 1));
  const isCurrentMonth = selectedMonth === `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}`;

  function moveMonth(amount: number) {
    const next = new Date(year, monthIndex + amount, 1);
    setSelectedMonth(`${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`);
  }

  function openForDate(day: number) {
    setError("");
    setForm({
      date: `${selectedMonth}-${String(day).padStart(2, "0")}`,
      title: "",
      type: "Culte",
      color: "blue",
      startTime: "",
      details: "",
    });
    setShowForm(true);
  }

  function openNewActivity() {
    const today = new Date();
    const currentDay = selectedMonth === `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`
      ? String(today.getDate()).padStart(2, "0")
      : "01";
    setError("");
    setForm({
      date: `${selectedMonth}-${currentDay}`,
      title: "",
      type: "Culte",
      color: "blue",
      startTime: "",
      details: "",
    });
    setShowForm(true);
  }

  function updateForm<K extends keyof ActivityFormValues>(field: K, value: ActivityFormValues[K]) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function saveActivity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      let saved: ActivityEvent;
      if (demo) {
        saved = { ...form, id: `ACT-${Date.now()}` };
      } else {
        if (!user) throw new Error("Connectez-vous pour enregistrer cette activité.");
        const response = await authedFetch(user, "/api/activities", {
          method: "POST",
          body: JSON.stringify({ ...form, startTime: form.startTime || undefined }),
        });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error ?? "Impossible d’ajouter l’activité.");
        saved = payload.event as ActivityEvent;
      }
      setEvents([...events, saved].sort((a, b) => a.date.localeCompare(b.date)));
      setSelectedMonth(saved.date.slice(0, 7));
      setShowForm(false);
      notify("Activité ajoutée au calendrier.");
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Impossible d’ajouter l’activité.";
      setError(message);
      notify(message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="page-heading heading-with-action">
        <div><span className="eyebrow">VIE DE L’ASSEMBLÉE · PROGRAMMATION</span><h1>Calendrier des activités</h1><p>Planifiez et consultez les événements de l’année de votre assemblée.</p></div>
      </div>
      <section className="panel annual-calendar-panel">
        <div className="annual-calendar-toolbar">
          <div><span className="eyebrow">PROGRAMME ANNUEL</span><h2>{monthTitle}</h2><p>{monthEvents.length} activité{monthEvents.length === 1 ? "" : "s"} programmée{monthEvents.length === 1 ? "" : "s"} ce mois-ci</p></div>
          <div className="calendar-controls">
            {canCreate && <button className="button button-primary" onClick={openNewActivity}><Plus size={17} /> Ajouter une activité</button>}
            <label className="month-picker"><span>Mois</span><input aria-label="Choisir le mois" type="month" value={selectedMonth} onChange={(event) => event.target.value && setSelectedMonth(event.target.value)} /></label>
            <button className="icon-button calendar-nav-button" aria-label="Mois précédent" onClick={() => moveMonth(-1)}><ChevronLeft size={19} /></button>
            <button className="button button-outline calendar-today-button" disabled={isCurrentMonth} onClick={() => setSelectedMonth(`${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}`)}>Ce mois-ci</button>
            <button className="icon-button calendar-nav-button" aria-label="Mois suivant" onClick={() => moveMonth(1)}><ChevronRight size={19} /></button>
          </div>
        </div>
        <div className="calendar-legend">{activityColorOptions.map((color) => <span key={color.value}><i className={`event-color-dot event-color-${color.value}`} />{color.label}</span>)}</div>
        <div className="annual-calendar-grid" role="grid" aria-label={`Calendrier des activités : ${monthTitle}`}>
          {["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"].map((day) => <div className="calendar-weekday" role="columnheader" key={day}>{day}</div>)}
          {monthDays.map((day, index) => {
            if (!day) return <div className="calendar-day calendar-day-empty" role="gridcell" key={`empty-${index}`} />;
            const dayEvents = eventsByDay.get(day) ?? [];
            const today = new Date();
            const isToday = today.getFullYear() === year && today.getMonth() === monthIndex && today.getDate() === day;
            return <button className={`calendar-day${isToday ? " calendar-day-today" : ""}`} role="gridcell" key={day} onClick={() => canCreate && openForDate(day)} title={canCreate ? "Cliquer pour ajouter une activité à cette date" : undefined}>
              <span className="calendar-day-number">{day}</span>
              <span className="calendar-day-events">{dayEvents.slice(0, 2).map((activity) => <span className={`calendar-event-chip event-color-${activity.color}`} key={activity.id} title={`${activity.title} · ${activity.type}`}>{activity.title}</span>)}
                {dayEvents.length > 2 && <span className="calendar-more-events">+{dayEvents.length - 2} autres</span>}
              </span>
            </button>;
          })}
        </div>
        <div className="calendar-events-list">
          <div className="calendar-events-heading"><h3>Activités de {monthTitle}</h3><span>{monthEvents.length} événement{monthEvents.length === 1 ? "" : "s"}</span></div>
          {monthEvents.length ? monthEvents.map((activity) => <article className="calendar-event-row" key={activity.id}>
            <span className={`calendar-event-indicator event-color-${activity.color}`} />
            <time dateTime={activity.date}>{new Date(`${activity.date}T12:00:00`).getDate()}<small>{new Intl.DateTimeFormat("fr-FR", { weekday: "short" }).format(new Date(`${activity.date}T12:00:00`))}</small></time>
            <div><b>{activity.title}</b><span>{activity.type}{activity.startTime ? ` · ${activity.startTime}` : ""}</span>{activity.details && <p>{activity.details}</p>}</div>
          </article>) : <p className="calendar-empty-state">Aucun événement prévu pour ce mois. {canCreate ? "Ajoutez une activité pour la faire apparaître dans le calendrier." : ""}</p>}
        </div>
      </section>
      {showForm && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowForm(false); }}>
        <form className="modal-card activity-form-modal" onSubmit={saveActivity} role="dialog" aria-modal="true" aria-labelledby="activity-form-title">
          <div className="activity-dialog-header"><div><span className="eyebrow">PROGRAMMATION ANNUELLE</span><h2 id="activity-form-title">Ajouter un événement</h2><p>Renseignez l’activité pour l’ajouter au calendrier de l’assemblée.</p></div><button className="icon-button" type="button" aria-label="Fermer" onClick={() => setShowForm(false)}><X size={20} /></button></div>
          <div className="activity-dialog-content">
            <div className="activity-form-grid">
              <label className="form-field activity-form-wide"><span>Nom de l’activité <i>*</i></span><input autoFocus required minLength={2} maxLength={120} value={form.title} onChange={(event) => updateForm("title", event.target.value)} placeholder="Ex. Veillée de prière" /></label>
              <label className="form-field"><span>Type d’activité <i>*</i></span><select required value={form.type} onChange={(event) => updateForm("type", event.target.value as ActivityType)}>{activityTypeOptions.map((type) => <option key={type}>{type}</option>)}</select></label>
              <label className="form-field"><span>Couleur au calendrier</span><select value={form.color} onChange={(event) => updateForm("color", event.target.value as ActivityColor)}>{activityColorOptions.map((color) => <option key={color.value} value={color.value}>{color.label}</option>)}</select></label>
              <label className="form-field"><span>Date <i>*</i></span><input required type="date" value={form.date} onChange={(event) => updateForm("date", event.target.value)} /></label>
              <label className="form-field"><span>Heure (facultative)</span><input type="time" value={form.startTime ?? ""} onChange={(event) => updateForm("startTime", event.target.value)} /></label>
              <label className="form-field activity-form-wide"><span>Description / lieu</span><textarea rows={3} maxLength={1000} value={form.details ?? ""} onChange={(event) => updateForm("details", event.target.value)} placeholder="Ajoutez des précisions utiles aux participants." /></label>
            </div>
            {error && <p className="form-error activity-form-error" role="alert">{error}</p>}
          </div>
          <div className="activity-dialog-footer"><button className="button button-outline" type="button" onClick={() => setShowForm(false)}>Annuler</button><button className="button button-primary" type="submit" disabled={saving}>{saving ? "Enregistrement…" : "Ajouter au calendrier"} <Plus size={17} /></button></div>
        </form>
      </div>}
    </>
  );
}

type RegistrationRequest = {
  id: string;
  first_name: string;
  last_name: string;
  birth_date: string;
  email: string;
  phone: string | null;
  role: AppRole;
  region: string;
  assembly: string;
  requested_at: string;
};

function RegistrationAdmin({ user, notify }: { user: User; notify: (message: string) => void }) {
  const [requests, setRequests] = useState<RegistrationRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [credentials, setCredentials] = useState<{ identifier: string; username: string; initialPassword: string } | null>(null);

  const fetchRequests = useCallback(async () => {
    const response = await authedFetch(user, "/api/admin/registration-requests");
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error ?? "Impossible de charger les demandes.");
    return payload.requests as RegistrationRequest[];
  }, [user]);

  useEffect(() => {
    let active = true;
    fetchRequests().then((items) => {
      if (active) setRequests(items);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "Impossible de charger les demandes.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [fetchRequests]);

  async function review(item: RegistrationRequest, decision: "approve" | "reject") {
    if (decision === "reject" && !window.confirm(`Refuser la demande de ${item.first_name} ${item.last_name} ?`)) return;
    setBusyId(item.id);
    setError("");
    try {
      const response = await authedFetch(user, "/api/admin/registration-requests", {
        method: "POST",
        body: JSON.stringify({ requestId: item.id, decision }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Impossible de traiter cette demande.");
      setRequests((current) => current.filter((request) => request.id !== item.id));
      setCredentials(payload.credentials ?? null);
      notify(decision === "approve" ? "Compte créé. Communiquez les identifiants initiaux à l’utilisateur." : "Demande refusée.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Impossible de traiter cette demande.");
    } finally {
      setBusyId("");
    }
  }

  const roleNames: Record<AppRole, string> = {
    admin: "Administrateur",
    regional_pastor: "Pasteur régional",
    treasurer: "Trésorier",
    pastor: "Pasteur local",
    cac: "Commissaire aux comptes",
    movement_leader: "Responsable de mouvement",
    secretary: "Secrétaire (ancien rôle)",
  };

  return (
    <>
      <div className="page-heading"><span className="eyebrow">ADMINISTRATION</span><h1>Demandes d’inscription</h1><p>Vérifiez les renseignements avant de créer un compte utilisateur.</p></div>
      {credentials && <section className="panel credential-panel"><h2>Compte créé — transmettez ces identifiants à l’utilisateur</h2><p>Le mot de passe initial est affiché une seule fois. Conservez-le de façon sécurisée et communiquez-le directement à l’utilisateur.</p><div><b>Identifiant :</b> {credentials.identifier}</div><div><b>Nom d’utilisateur :</b> {credentials.username}</div><div><b>Mot de passe initial :</b> <code>{credentials.initialPassword}</code></div><button className="button button-outline" onClick={() => setCredentials(null)}>Masquer les identifiants</button></section>}
      {error && <p className="form-error admin-error" role="alert">{error}</p>}
      {loading ? <div className="panel admin-empty">Chargement des demandes…</div> : requests.length === 0 ? <div className="panel admin-empty">Aucune demande d’inscription en attente.</div> : (
        <div className="registration-request-list">{requests.map((item) => <section className="panel registration-request" key={item.id}>
          <div className="registration-request-head"><div><h2>{item.first_name} {item.last_name}</h2><span className="muted">{item.email}{item.phone ? ` · ${item.phone}` : ""}</span></div><span className="status-tag status-pending">En attente</span></div>
          <dl><div><dt>Date de naissance</dt><dd>{formatDate(item.birth_date.slice(0, 10))}</dd></div><div><dt>Poste demandé</dt><dd>{roleNames[item.role]}</dd></div><div><dt>Région</dt><dd>{item.region}</dd></div><div><dt>Assemblée</dt><dd>{item.assembly}</dd></div><div><dt>Demande reçue</dt><dd>{formatDate(item.requested_at.slice(0, 10))}</dd></div></dl>
          <div className="registration-request-actions"><button className="button button-outline" type="button" disabled={Boolean(busyId)} onClick={() => review(item, "reject")}>Refuser</button><button className="button button-primary" type="button" disabled={Boolean(busyId)} onClick={() => review(item, "approve")}>{busyId === item.id ? "Traitement…" : "Valider et créer le compte"}</button></div>
        </section>)}</div>
      )}
    </>
  );
}

function FirstLoginCredentialsModal({
  user,
  identifier,
  initialUsername,
  onComplete,
}: {
  user: User;
  identifier: string;
  initialUsername: string;
  onComplete: (message: string) => void;
}) {
  const [username, setUsername] = useState(initialUsername);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (newPassword && newPassword !== confirmPassword) {
      setError("Les nouveaux mots de passe ne correspondent pas.");
      return;
    }
    if (newPassword && newPassword.length < 12) {
      setError("Choisissez un mot de passe d’au moins 12 caractères.");
      return;
    }
    setSaving(true);
    try {
      const response = await authedFetch(user, "/api/profile/credentials", {
        method: "POST",
        body: JSON.stringify({
          username: username.trim().toLowerCase(),
          ...(newPassword ? { newPassword } : {}),
          markOnboardingComplete: true,
        }),
      });
      const payload = await response.json() as { error?: string; passwordUpdated?: boolean };
      if (!response.ok) {
        throw new Error(payload.error ?? "Impossible de mettre à jour vos identifiants.");
      }
      onComplete(payload.passwordUpdated
        ? "Vos identifiants et votre mot de passe ont été mis à jour."
        : "Votre nom d’utilisateur a été enregistré.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Impossible de mettre à jour vos identifiants.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSkip() {
    setError("");
    setSaving(true);
    try {
      const response = await authedFetch(user, "/api/profile/credentials", {
        method: "POST",
        body: JSON.stringify({ markOnboardingComplete: true }),
      });
      const payload = await response.json() as { error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? "Impossible de fermer cette fenêtre.");
      }
      onComplete("Vous pourrez modifier vos identifiants à tout moment dans Sécurité du compte.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Impossible de fermer cette fenêtre.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="first-login-title"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 100,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "1rem",
        backgroundColor: "rgba(15, 23, 42, 0.72)",
      }}
    >
      <div className="panel" style={{ width: "100%", maxWidth: "480px", padding: "1.5rem" }}>
        <span className="eyebrow">PREMIÈRE CONNEXION</span>
        <h2 id="first-login-title" style={{ marginTop: "0.35rem" }}>Personnalisez vos identifiants</h2>
        <p className="muted" style={{ marginTop: "0.4rem", marginBottom: "1rem" }}>
          Ce compte utilise des identifiants par défaut. Votre identifiant de connexion reste fixe, mais vous pouvez choisir votre propre nom d’utilisateur et mot de passe.
        </p>
        <div className="account-security-identifiers" style={{ marginBottom: "1rem" }}>
          <span>Identifiant fixe</span>
          <b>{identifier || "Non renseigné"}</b>
        </div>
        <form className="account-security-form" onSubmit={handleSave} style={{ display: "grid", gap: "0.75rem" }}>
          <div>
            <label className="field-label" htmlFor="first-login-username">Nom d’utilisateur</label>
            <input
              id="first-login-username"
              autoComplete="username"
              required
              minLength={3}
              maxLength={64}
              pattern="[a-zA-Z0-9][a-zA-Z0-9._-]{1,62}[a-zA-Z0-9]"
              value={username}
              onChange={(event) => setUsername(event.target.value.toLowerCase())}
            />
          </div>
          <div>
            <label className="field-label" htmlFor="first-login-password">Nouveau mot de passe (optionnel, 12 caractères min.)</label>
            <input
              id="first-login-password"
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={256}
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
            />
          </div>
          <div>
            <label className="field-label" htmlFor="first-login-confirm">Confirmer le nouveau mot de passe</label>
            <input
              id="first-login-confirm"
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={256}
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
            />
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginTop: "0.25rem" }}>
            <button className="button button-primary" type="submit" disabled={saving || !username}>
              {saving ? "Enregistrement…" : "Enregistrer mes identifiants"}
            </button>
            <button className="button button-outline" type="button" disabled={saving} onClick={handleSkip}>
              Plus tard
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function Home() {
  const [theme, setTheme] = useState<Theme>(() => typeof window !== "undefined" && window.localStorage.getItem("epm-life-theme") === "dark" ? "dark" : "light");
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [demo, setDemo] = useState(false);
  const [view, setView] = useState<View>("dashboard");
  const [treasuryTab, setTreasuryTab] = useState<TreasuryTab>("caisse");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [notice, setNotice] = useState("");
  const [entries, setEntries] = useState<Entry[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [activities, setActivities] = useState<ActivityEvent[]>([]);
  const [attendance, setAttendance] = useState<number[]>([]);
  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  const [liveLoading, setLiveLoading] = useState(false);
  const [appRole, setAppRole] = useState<AppRole | null>(null);
  const [assemblies, setAssemblies] = useState<Assembly[]>([]);
  const [selectedAssemblyId, setSelectedAssemblyId] = useState("");
  const [referenceAssemblyFilter, setReferenceAssemblyFilter] = useState("all");
  const [firstLoginPrompt, setFirstLoginPrompt] = useState<{ identifier: string; username: string } | null>(null);

  useEffect(() => {
    if (!firebaseAuth) return;
    return onAuthStateChanged(firebaseAuth, (currentUser) => {
      setFirebaseUser(currentUser);
      setLiveLoading(Boolean(currentUser));
      setAppRole(null);
      setAssemblies([]);
      setSelectedAssemblyId("");
      setFirstLoginPrompt(null);
      setNotice("");
      if (currentUser) {
        setDemo(false);
        setEntries([]);
        setExpenses([]);
        setServices([]);
        setActivities([]);
        setAttendance([]);
        setDashboardData(null);
      }
    });
  }, []);

  useEffect(() => {
    if (demo || !firebaseUser) return;
    const user = firebaseUser;
    let active = true;
    let loadingAssemblyData = false;
    async function loadProfile() {
      try {
        const profileResponse = await authedFetch(user, "/api/profile");
        const profilePayload = await profileResponse.json() as {
          profile?: {
            role?: AppRole;
            assembly_id?: string | null;
            region_id?: string | null;
            login_identifier?: string;
            username?: string;
            must_change_credentials?: boolean;
          };
          error?: string;
        };
        if (!profileResponse.ok || !profilePayload.profile?.role) {
          throw new Error(profilePayload.error ?? "Impossible de vérifier les droits du compte.");
        }
        const assembliesResponse = await authedFetch(user, "/api/assemblies");
        const assembliesPayload = await assembliesResponse.json() as { assemblies?: Assembly[]; error?: string };
        if (!assembliesResponse.ok) throw new Error(assembliesPayload.error ?? "Impossible de charger les assemblées accessibles.");
        if (!active) return;
        const role = profilePayload.profile.role;
        const allowedAssemblies = assembliesPayload.assemblies ?? [];
        const isCentralRole = role === "admin" || role === "regional_pastor";
        if (isCentralRole && allowedAssemblies.length === 0) {
          throw new Error("Aucune assemblée n’est disponible pour votre compte.");
        }
        if (!isCentralRole && (!profilePayload.profile.assembly_id
          || !allowedAssemblies.some((assembly) => assembly.id === profilePayload.profile?.assembly_id))) {
          throw new Error("Aucune assemblée accessible n’est associée à votre profil.");
        }
        loadingAssemblyData = !isCentralRole;
        setAssemblies(allowedAssemblies);
        setSelectedAssemblyId(isCentralRole ? "" : profilePayload.profile.assembly_id ?? "");
        setAppRole(role);
        setFirstLoginPrompt(profilePayload.profile.must_change_credentials === true ? {
          identifier: profilePayload.profile.login_identifier ?? "",
          username: profilePayload.profile.username ?? "",
        } : null);
        setView(role === "cac" ? "treasury" : "dashboard");
      } catch (error) {
        if (active) {
          setAppRole(null);
          setNotice(error instanceof Error ? error.message : "Impossible de charger le profil.");
        }
      } finally {
        if (active && !loadingAssemblyData) setLiveLoading(false);
      }
    }

    void loadProfile();
    return () => { active = false; };
  }, [demo, firebaseUser]);

  useEffect(() => {
    if (demo || !firebaseUser || !appRole || !selectedAssemblyId) return;
    const user = firebaseUser;
    const role = appRole;
    const assemblyQuery = `?assemblyId=${encodeURIComponent(selectedAssemblyId)}`;
    let active = true;

    async function loadAssemblyData() {
      try {
        const [entryResponse, expenseResponse, overviewResponse, serviceResponse, activityResponse] = await Promise.all([
          authedFetch(user, `/api/treasury/entries${assemblyQuery}`),
          authedFetch(user, `/api/treasury/expenses${assemblyQuery}`),
          authedFetch(user, `/api/overview${assemblyQuery}`),
          role === "cac" ? Promise.resolve(null) : authedFetch(user, `/api/cults${assemblyQuery}`),
          role === "cac" ? Promise.resolve(null) : authedFetch(user, `/api/activities${assemblyQuery}`),
        ]);
        const [entryPayload, expensePayload, overviewPayload, servicePayload, activityPayload] = await Promise.all([
          entryResponse.json(),
          expenseResponse.json(),
          overviewResponse.json(),
          serviceResponse ? serviceResponse.json() : Promise.resolve(null),
          activityResponse ? activityResponse.json() : Promise.resolve(null),
        ]);
        if (!entryResponse.ok) throw new Error(entryPayload.error ?? "Impossible de charger les dîmes et les offrandes.");
        if (!expenseResponse.ok) throw new Error(expensePayload.error ?? "Impossible de charger les dépenses.");
        if (!overviewResponse.ok) throw new Error(overviewPayload.error ?? "Impossible de charger le tableau de bord.");
        if (serviceResponse && !serviceResponse.ok) throw new Error(servicePayload.error ?? "Impossible de charger les cultes.");
        if (activityResponse && !activityResponse.ok) throw new Error(activityPayload.error ?? "Impossible de charger le calendrier des activités.");
        if (!active) return;

        setEntries(entryPayload.entries.map((item: { id: string; entry_date: string; category: string; origin: string; payment_method: string; amount: number; destination: string; reference?: string }) => ({
          id: item.reference || item.id.slice(0, 8).toUpperCase(),
          apiId: item.id,
          date: formatDate(item.entry_date.slice(0, 10)),
          label: item.category,
          type: item.origin,
          method: item.payment_method,
          amount: Number(item.amount),
          destination: item.destination,
        })));
        setExpenses(expensePayload.expenses.map((item: { id: string; expense_date: string; scope: "locale" | "nationale"; label: string; category: string; beneficiary: string; amount: number; status: string; validated_by: string | null; receipt_url: string }) => ({
          id: `DEP-${item.id.slice(0, 8).toUpperCase()}`,
          apiId: item.id,
          date: formatDate(item.expense_date.slice(0, 10)),
          label: item.label || item.category,
          category: item.category,
          beneficiary: item.beneficiary,
          amount: Number(item.amount),
          scope: item.scope,
          status: item.status === "payée" ? "Payée" : item.status === "validée" ? "Validée" : item.status === "rejetée" ? "Rejetée" : "À valider",
          firstApproval: Boolean(item.validated_by),
          receipt: item.receipt_url,
        })));

        if (role === "cac") {
          setServices([]);
          setActivities([]);
          setAttendance([]);
          setDashboardData(null);
          return;
        }

        const categoriesByName = overviewPayload.attendanceByCategory as Record<string, number>;
        if (!serviceResponse || !servicePayload) throw new Error("Les données des cultes sont indisponibles.");
        if (!activityResponse || !activityPayload) throw new Error("Les données du calendrier sont indisponibles.");
        setDashboardData({
          monthlyRevenue: Number(overviewPayload.finance.monthly_revenue),
          monthlyExpenses: Number(overviewPayload.finance.monthly_expenses),
          toTransfer: Number(overviewPayload.finance.to_transfer),
          latestAttendance: Number(overviewPayload.latestAttendance),
          attendanceByCategory: categoriesByName,
          pendingExpenses: Number(overviewPayload.pendingExpenses),
        });
        setServices(servicePayload.services.map((item: {
          id: string;
          service_date: string;
          service_type: string;
          designation?: string;
          start_time?: string | null;
          end_time?: string | null;
          direction_leader?: string | null;
          adoration_leader?: string | null;
          adoration_references?: string | null;
          adoration_content?: string | null;
          preacher: string | null;
          sermon_references?: string | null;
          sermon_points?: string[];
          announcements?: string | null;
          opening_prayer_leader?: string | null;
          teaching_leader?: string | null;
          teaching_content?: string | null;
          prayer_leader?: string | null;
          prayer_topics?: string[];
          offering_amount?: number | null;
          attendance: number;
        }) => ({
          id: item.id,
          date: item.service_date.slice(0, 10),
          type: item.service_type,
          designation: item.designation,
          startTime: item.start_time ?? undefined,
          endTime: item.end_time ?? undefined,
          directionLeader: item.direction_leader ?? undefined,
          adorationLeader: item.adoration_leader ?? undefined,
          adorationReferences: item.adoration_references ?? undefined,
          adorationContent: item.adoration_content ?? undefined,
          preacher: item.preacher || "À désigner",
          sermonReferences: item.sermon_references ?? undefined,
          sermonPoints: item.sermon_points ?? [],
          announcements: item.announcements ?? undefined,
          openingPrayerLeader: item.opening_prayer_leader ?? undefined,
          teachingLeader: item.teaching_leader ?? undefined,
          teachingContent: item.teaching_content ?? undefined,
          prayerLeader: item.prayer_leader ?? undefined,
          prayerTopics: item.prayer_topics ?? [],
          offeringAmount: item.offering_amount ?? null,
          attendance: Number(item.attendance),
        })));
        setActivities(activityPayload.events.map((item: {
          id: string;
          date: string;
          title: string;
          type: ActivityType;
          color: ActivityColor;
          startTime?: string | null;
          details?: string;
        }) => ({
          id: item.id,
          date: item.date,
          title: item.title,
          type: item.type,
          color: item.color,
          startTime: item.startTime ?? undefined,
          details: item.details ?? "",
        })));
      } catch (error) {
        if (active) setNotice(error instanceof Error ? error.message : "Impossible de charger les données.");
      } finally {
        if (active) setLiveLoading(false);
      }
    }

    void loadAssemblyData();
    return () => { active = false; };
  }, [demo, firebaseUser, appRole, selectedAssemblyId]);

  const title = useMemo(() => ({
    dashboard: "EPM Life · Tableau de bord",
    treasury: "EPM Life · Trésorerie",
    services: "EPM Life · Cultes",
    activities: "EPM Life · Calendrier des activités",
    admin: "EPM Life · Inscriptions",
    "reference-users": "EPM Life · Utilisateurs",
    "reference-assemblies": "EPM Life · Assemblées",
    statistics: "EPM Life · Statistiques",
  })[view], [view]);
  const accountName = demo ? "Pasteur Brou" : firebaseUser?.displayName || firebaseUser?.email || "Responsable EPM";
  const accountRole = demo ? "Mode démonstration" : appRole ? ({ admin: "Administrateur", regional_pastor: "Pasteur régional", treasurer: "Trésorier", pastor: "Pasteur local", cac: "Commissaire aux comptes", movement_leader: "Responsable de mouvement", secretary: "Secrétaire (ancien rôle)" } satisfies Record<AppRole, string>)[appRole] : "Compte connecté";
  const selectedAssembly = assemblies.find((assembly) => assembly.id === selectedAssemblyId);
  const isCentralViewer = appRole === "admin" || appRole === "regional_pastor";
  const assemblyName = demo ? "Assemblée Jérusalem" : selectedAssembly?.name ?? (isCentralViewer ? "Choisir une assemblée" : "Votre assemblée");
  const assemblyRegion = demo ? "Région Sud" : selectedAssembly?.region ?? "";
  const activeView: View = appRole === "cac" ? "treasury" : view;
  const navigateToView = (next: View) => {
    if (appRole !== "cac" || next === "treasury") setView(next);
  };
  useEffect(() => { document.title = title; }, [title]);
  useEffect(() => { window.localStorage.setItem("epm-life-theme", theme); }, [theme]);

  const notify = useCallback((message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 3800);
  }, []);
  const syncAssemblyOptions = useCallback((assemblyOptions: Array<{ id: string; name: string; region_id: string; region: string }>) => {
    setAssemblies(assemblyOptions.map(({ id, name, region_id, region }) => ({ id, name, region_id, region })));
  }, []);
  const refreshAssemblyOptions = useCallback(async () => {
    if (demo || !firebaseUser) return;
    try {
      const response = await authedFetch(firebaseUser, "/api/assemblies");
      const payload = await response.json() as { assemblies?: Assembly[]; error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Impossible d’actualiser les assemblées.");
      setAssemblies(payload.assemblies ?? []);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Impossible d’actualiser les assemblées.");
    }
  }, [demo, firebaseUser]);

  async function login(identifier: string, username: string, password: string) {
    if (!firebaseAuth) throw new Error("Firebase n’est pas encore configuré. Utilisez la démo ou renseignez .env.local.");
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ identifier, username, password }),
    });
    const payload = await response.json() as { customToken?: string; error?: string };
    if (!response.ok || !payload.customToken) {
      throw new Error(payload.error ?? "Identifiant, nom d’utilisateur ou mot de passe incorrect.");
    }
    await signInWithCustomToken(firebaseAuth, payload.customToken);
  }

  async function logout() {
    if (firebaseAuth && firebaseUser) await signOut(firebaseAuth);
    setFirebaseUser(null);
    setDemo(false);
    setAppRole(null);
    setAssemblies([]);
    setSelectedAssemblyId("");
    setView("dashboard");
    setEntries([]);
    setExpenses([]);
    setServices([]);
    setActivities([]);
    setAttendance([]);
  }

  function enterDemo() {
    setAssemblies([{ id: "assembly-jerusalem", name: "Assemblée Jérusalem", region_id: "region-sud", region: "Région Sud" }]);
    setSelectedAssemblyId("assembly-jerusalem");
    setEntries(initialEntries);
    setExpenses(initialExpenses);
    setServices(initialServices);
    setActivities(createDemoActivities(new Date().getFullYear()));
    setAttendance(initialAttendance);
    setDemo(true);
  }

  function changeAssembly(assemblyId: string) {
    setLiveLoading(Boolean(assemblyId));
    setEntries([]);
    setExpenses([]);
    setServices([]);
    setActivities([]);
    setAttendance([]);
    setDashboardData(null);
    setSelectedAssemblyId(assemblyId);
  }

  if (!demo && !firebaseUser) {
    return <LoginScreen onDemo={enterDemo} onLogin={login} />;
  }
  if (!demo && firebaseUser && !appRole) {
    return (
      <main className="main-content">
        {liveLoading
          ? <div className="loading-strip" role="status">Vérification des droits d’accès…</div>
          : <section className="panel admin-empty"><p className="form-error" role="alert">{notice || "Le profil de ce compte ne permet pas l’accès à l’application."}</p><button className="button button-outline" onClick={logout}>Se déconnecter</button></section>}
      </main>
    );
  }

  return (
    <AppShell
      view={activeView}
      setView={navigateToView}
      tab={treasuryTab}
      setTab={setTreasuryTab}
      mobileMenu={mobileMenu}
      setMobileMenu={setMobileMenu}
      onLogout={logout}
      onComingSoon={() => notify("Ce module n’est pas inclus dans le premier lot.")}
      accountName={accountName}
      accountRole={accountRole}
      assemblyName={assemblyName}
      assemblies={assemblies}
      selectedAssemblyId={selectedAssemblyId}
      onAssemblyChange={changeAssembly}
      onAssemblyOptionsRefresh={() => { void refreshAssemblyOptions(); }}
      canSelectAssembly={!demo && isCentralViewer}
      requiresAssemblySelection={!demo && isCentralViewer}
      user={firebaseUser}
      role={appRole}
      isAdmin={appRole === "admin"}
      isTreasuryOnly={appRole === "cac"}
      demo={demo}
      expenses={expenses}
      theme={theme}
      onThemeToggle={() => setTheme((current) => current === "dark" ? "light" : "dark")}
    >
      {notice && <div className="toast" role="status"><CircleCheck size={17} />{notice}<button onClick={() => setNotice("")} aria-label="Fermer"><X size={15} /></button></div>}
      {liveLoading && <div className="loading-strip">Chargement des données de l’assemblée…</div>}
      {activeView === "dashboard" && <Dashboard entries={entries} expenses={expenses} services={services} attendance={attendance} summary={dashboardData} displayName={accountName} assemblyName={assemblyName} assemblyRegion={assemblyRegion} canManageTreasury={demo || appRole === "treasurer" || appRole === "pastor"} goTreasury={(tab) => { setTreasuryTab(tab); navigateToView("treasury"); }} goServices={() => navigateToView("services")} />}
      {activeView === "treasury" && <Treasury tab={treasuryTab} setTab={setTreasuryTab} entries={entries} setEntries={setEntries} expenses={expenses} setExpenses={setExpenses} demo={demo} user={firebaseUser} assemblyId={selectedAssemblyId} assemblyName={assemblyName} role={appRole} notify={notify} />}
      {activeView === "services" && appRole !== "cac" && <Cults services={services} setServices={setServices} setAttendance={setAttendance} demo={demo} user={firebaseUser} assemblyId={selectedAssemblyId} role={appRole ?? "pastor"} notify={notify} />}
      {activeView === "activities" && appRole !== "cac" && <ActivityCalendar events={activities} setEvents={setActivities} demo={demo} user={firebaseUser} role={appRole ?? "pastor"} notify={notify} />}
      {activeView === "admin" && firebaseUser && appRole === "admin" && <RegistrationAdmin user={firebaseUser} notify={notify} />}
      {activeView === "reference-users" && (demo || appRole === "admin") && <ReferenceDataPage key="reference-users" section="users" user={firebaseUser} demo={demo} notify={notify} selectedAssemblyId={referenceAssemblyFilter} onAssemblyFilterChange={setReferenceAssemblyFilter} />}
      {activeView === "reference-assemblies" && (demo || appRole === "admin") && <ReferenceDataPage key="reference-assemblies" section="assemblies" user={firebaseUser} demo={demo} notify={notify} onAssemblyListChange={syncAssemblyOptions} onShowAssemblyUsers={(assemblyId) => { setReferenceAssemblyFilter(assemblyId); navigateToView("reference-users"); }} />}
      {activeView === "statistics" && appRole !== "cac" && <StatisticsPage demo={demo} user={firebaseUser} role={appRole ?? "pastor"} assemblyId={selectedAssemblyId} assemblyName={assemblyName} entries={entries} expenses={expenses} services={services} activities={activities} attendance={attendance} />}
      {!demo && firebaseUser && firstLoginPrompt && (
        <FirstLoginCredentialsModal
          user={firebaseUser}
          identifier={firstLoginPrompt.identifier}
          initialUsername={firstLoginPrompt.username}
          onComplete={(message) => {
            setFirstLoginPrompt(null);
            notify(message);
          }}
        />
      )}
    </AppShell>
  );
}
