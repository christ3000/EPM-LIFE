"use client";

import {
  AlertTriangle,
  Eye,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  UserRound,
  UsersRound,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { User } from "firebase/auth";

type ReferenceRole = "admin" | "regional_pastor" | "treasurer" | "pastor" | "cac" | "movement_leader" | "secretary";
type ReferenceUserStatus = "active" | "pending" | "suspended" | "missing";
type ReferenceUser = {
  id: string;
  full_name: string;
  email: string;
  role: string;
  assembly_id: string;
  assembly: string;
  status: ReferenceUserStatus;
  last_sign_in_at: string | null;
  phone: string;
  birth_date: string;
};
type ReferenceAssembly = {
  id: string;
  name: string;
  country_code: string;
  region_id: string;
  region: string;
  users_count: number;
  status?: string;
};
type ReferenceRegion = { id: string; name: string };
type ReferencePayload = {
  users: ReferenceUser[];
  assemblies: ReferenceAssembly[];
  regions: ReferenceRegion[];
};
type UserRequestForm = {
  firstName: string;
  lastName: string;
  birthDate: string;
  email: string;
  phone: string;
  role: Exclude<ReferenceRole, "admin" | "secretary"> | "";
  regionId: string;
  assemblyId: string;
};

const roleLabels: Record<ReferenceRole, string> = {
  admin: "Administrateur",
  regional_pastor: "Pasteur régional",
  treasurer: "Trésorier",
  pastor: "Pasteur local",
  cac: "Commissaire aux comptes",
  movement_leader: "Responsable de mouvement",
  secretary: "Secrétaire (ancien rôle)",
};

const countries = [
  { code: "BJ", name: "Bénin" },
  { code: "BF", name: "Burkina Faso" },
  { code: "CV", name: "Cabo Verde" },
  { code: "CI", name: "Côte d’Ivoire" },
  { code: "GM", name: "Gambie" },
  { code: "GH", name: "Ghana" },
  { code: "GN", name: "Guinée" },
  { code: "GW", name: "Guinée-Bissau" },
  { code: "LR", name: "Libéria" },
  { code: "ML", name: "Mali" },
  { code: "NE", name: "Niger" },
  { code: "NG", name: "Nigeria" },
  { code: "SN", name: "Sénégal" },
  { code: "SL", name: "Sierra Leone" },
  { code: "TG", name: "Togo" },
];

function countryName(code: string) {
  return countries.find((country) => country.code === code)?.name ?? code;
}

type FlagStripe = { x: number; y: number; width: number; height: number; fill: string };
type FlagDesign = {
  background: string;
  stripes?: FlagStripe[];
  canton?: { x: number; y: number; width: number; height: number; fill: string; starFill: string };
  stars?: { x: number; y: number; fill: string }[];
  circle?: { x: number; y: number; radius: number; fill: string };
};

const flagDesigns: Record<string, FlagDesign> = {
  BJ: { background: "#fff", stripes: [{ x: 0, y: 0, width: 24, height: 40, fill: "#008751" }, { x: 24, y: 0, width: 36, height: 20, fill: "#fcd116" }, { x: 24, y: 20, width: 36, height: 20, fill: "#e8112d" }] },
  BF: { background: "#ef2b2d", stripes: [{ x: 0, y: 20, width: 60, height: 20, fill: "#009e49" }], stars: [{ x: 30, y: 20, fill: "#fcd116" }] },
  CV: { background: "#003893", stripes: [{ x: 0, y: 25, width: 60, height: 2, fill: "#fff" }, { x: 0, y: 28, width: 60, height: 2, fill: "#cf2027" }, { x: 0, y: 31, width: 60, height: 2, fill: "#fff" }], stars: [{ x: 24, y: 15, fill: "#f7d116" }, { x: 28, y: 12, fill: "#f7d116" }, { x: 33, y: 11, fill: "#f7d116" }, { x: 38, y: 12, fill: "#f7d116" }, { x: 42, y: 15, fill: "#f7d116" }, { x: 43, y: 20, fill: "#f7d116" }, { x: 40, y: 24, fill: "#f7d116" }, { x: 35, y: 26, fill: "#f7d116" }, { x: 30, y: 25, fill: "#f7d116" }, { x: 26, y: 22, fill: "#f7d116" }] },
  CI: { background: "#fff", stripes: [{ x: 0, y: 0, width: 20, height: 40, fill: "#f77f00" }, { x: 40, y: 0, width: 20, height: 40, fill: "#009e60" }] },
  GM: { background: "#fff", stripes: [{ x: 0, y: 0, width: 60, height: 14, fill: "#ce1126" }, { x: 0, y: 16, width: 60, height: 8, fill: "#0c1c8c" }, { x: 0, y: 26, width: 60, height: 14, fill: "#3a7728" }] },
  GH: { background: "#fcd116", stripes: [{ x: 0, y: 0, width: 60, height: 13, fill: "#ce1126" }, { x: 0, y: 27, width: 60, height: 13, fill: "#006b3f" }], stars: [{ x: 30, y: 20, fill: "#111" }] },
  GN: { background: "#fcd116", stripes: [{ x: 0, y: 0, width: 20, height: 40, fill: "#ce1126" }, { x: 40, y: 0, width: 20, height: 40, fill: "#009460" }] },
  GW: { background: "#fcd116", stripes: [{ x: 0, y: 0, width: 22, height: 40, fill: "#ce1126" }, { x: 22, y: 20, width: 38, height: 20, fill: "#009e49" }], stars: [{ x: 11, y: 20, fill: "#111" }] },
  LR: { background: "#fff", stripes: Array.from({ length: 11 }, (_, index) => ({ x: 0, y: index * (40 / 11), width: 60, height: 40 / 11, fill: index % 2 === 0 ? "#bf0a30" : "#fff" } as FlagStripe)), canton: { x: 0, y: 0, width: 24, height: 21, fill: "#002868", starFill: "#fff" } },
  ML: { background: "#fcd116", stripes: [{ x: 0, y: 0, width: 20, height: 40, fill: "#14b53a" }, { x: 40, y: 0, width: 20, height: 40, fill: "#ce1126" }] },
  NE: { background: "#fff", stripes: [{ x: 0, y: 0, width: 60, height: 13, fill: "#e05206" }, { x: 0, y: 27, width: 60, height: 13, fill: "#0db02b" }], circle: { x: 30, y: 20, radius: 5, fill: "#e05206" } },
  NG: { background: "#fff", stripes: [{ x: 0, y: 0, width: 20, height: 40, fill: "#008751" }, { x: 40, y: 0, width: 20, height: 40, fill: "#008751" }] },
  SN: { background: "#fdef42", stripes: [{ x: 0, y: 0, width: 20, height: 40, fill: "#00853f" }, { x: 40, y: 0, width: 20, height: 40, fill: "#e31b23" }], stars: [{ x: 30, y: 20, fill: "#00853f" }] },
  SL: { background: "#fff", stripes: [{ x: 0, y: 0, width: 60, height: 13, fill: "#1eb53a" }, { x: 0, y: 27, width: 60, height: 13, fill: "#0072c6" }] },
  TG: { background: "#ffce00", stripes: [{ x: 0, y: 0, width: 60, height: 8, fill: "#006a4e" }, { x: 0, y: 16, width: 60, height: 8, fill: "#006a4e" }, { x: 0, y: 32, width: 60, height: 8, fill: "#006a4e" }], canton: { x: 0, y: 0, width: 22, height: 20, fill: "#d21034", starFill: "#fff" } },
};

function starPoints(cx: number, cy: number, outerRadius: number, innerRadius: number) {
  return Array.from({ length: 10 }, (_, index) => {
    const radius = index % 2 === 0 ? outerRadius : innerRadius;
    const angle = -Math.PI / 2 + (index * Math.PI) / 5;
    return `${cx + Math.cos(angle) * radius},${cy + Math.sin(angle) * radius}`;
  }).join(" ");
}

function CountryFlag({ code }: { code: string }) {
  const design = flagDesigns[code.toUpperCase()];
  return <svg className="country-flag" viewBox="0 0 60 40" aria-hidden="true" focusable="false">
    <rect width="60" height="40" fill={design?.background ?? "#e2e8f0"} />
    {design?.stripes?.map((stripe, index) => <rect key={`stripe-${index}`} {...stripe} />)}
    {design?.canton && <>
      <rect x={design.canton.x} y={design.canton.y} width={design.canton.width} height={design.canton.height} fill={design.canton.fill} />
      <polygon points={starPoints(design.canton.width / 2, design.canton.height / 2, 6, 2.7)} fill={design.canton.starFill} />
    </>}
    {design?.circle && <circle {...design.circle} />}
    {design?.stars?.map((star, index) => <polygon key={`star-${index}`} points={starPoints(star.x, star.y, 5, 2.2)} fill={star.fill} />)}
    {!design && <text x="30" y="27" fill="#334155" fontSize="18" fontWeight="700" textAnchor="middle">{code.toUpperCase()}</text>}
    <rect x=".5" y=".5" width="59" height="39" fill="none" stroke="rgba(0,0,0,.18)" />
  </svg>;
}

const demoData: ReferencePayload = {
  users: [
    { id: "demo-admin", full_name: "Administrateur EPM", email: "admin@epm.local", role: "admin", assembly_id: "assembly-jerusalem", assembly: "Assemblée Jérusalem", status: "active", last_sign_in_at: null, phone: "", birth_date: "" },
    { id: "demo-pastor", full_name: "Pasteur Brou", email: "pasteur@epm.local", role: "pastor", assembly_id: "assembly-jerusalem", assembly: "Assemblée Jérusalem", status: "active", last_sign_in_at: null, phone: "", birth_date: "" },
    { id: "demo-treasurer", full_name: "Trésorier EPM", email: "tresorier@epm.local", role: "treasurer", assembly_id: "assembly-jerusalem", assembly: "Assemblée Jérusalem", status: "active", last_sign_in_at: null, phone: "", birth_date: "" },
  ],
  assemblies: [
    { id: "assembly-jerusalem", name: "Assemblée Jérusalem", country_code: "CI", region_id: "region-sud", region: "Région Sud", users_count: 3, status: "active" },
  ],
  regions: [
    { id: "region-sud", name: "Région Sud" },
    { id: "region-nord", name: "Région Nord" },
  ],
};

const emptyUserForm = (): UserRequestForm => ({
  firstName: "",
  lastName: "",
  birthDate: "",
  email: "",
  phone: "",
  role: "",
  regionId: "",
  assemblyId: "",
});

async function authenticatedFetch(user: User, path: string, init?: RequestInit) {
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

async function fetchReferenceData(user: User): Promise<ReferencePayload> {
  const response = await authenticatedFetch(user, "/api/admin/reference-data");
  const payload = await response.json() as ReferencePayload & { error?: string };
  if (!response.ok) throw new Error(payload.error ?? "Impossible de charger les données de référence.");
  return payload;
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] ?? "").join("").toUpperCase() || "?";
}

function formatLastSeen(value: string | null) {
  if (!value) return "Jamais connecté";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Inconnue";
  return new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short" }).format(date);
}

function statusLabel(status: ReferenceUserStatus) {
  if (status === "active") return "Actif";
  if (status === "pending") return "En attente";
  if (status === "suspended") return "Suspendu";
  return "Profil incomplet";
}

export function ReferenceDataPage({
  section,
  user,
  demo,
  notify,
  selectedAssemblyId,
  onAssemblyFilterChange,
  onShowAssemblyUsers,
  onAssemblyListChange,
}: {
  section: "users" | "assemblies";
  user: User | null;
  demo: boolean;
  notify: (message: string) => void;
  selectedAssemblyId?: string;
  onAssemblyFilterChange?: (assemblyId: string) => void;
  onShowAssemblyUsers?: (assemblyId: string) => void;
  onAssemblyListChange?: (assemblies: Array<{ id: string; name: string; region_id: string; region: string }>) => void;
}) {
  const [data, setData] = useState<ReferencePayload>(demo ? demoData : { users: [], assemblies: [], regions: [] });
  const [loading, setLoading] = useState(!demo && Boolean(user));
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [regionFilter, setRegionFilter] = useState("all");
  const [localAssemblyFilter, setLocalAssemblyFilter] = useState("all");
  const [showUserForm, setShowUserForm] = useState(false);
  const [showAssemblyForm, setShowAssemblyForm] = useState(false);
  const [editingAssembly, setEditingAssembly] = useState<ReferenceAssembly | null>(null);
  const [selectedUser, setSelectedUser] = useState<ReferenceUser | null>(null);
  const [selectedAssembly, setSelectedAssembly] = useState<ReferenceAssembly | null>(null);
  const [userForm, setUserForm] = useState<UserRequestForm>(emptyUserForm);
  const [assemblyForm, setAssemblyForm] = useState({ name: "", regionId: "", countryCode: "CI", status: "active" });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (demo || !user) return;
    let active = true;
    fetchReferenceData(user)
      .then((payload) => {
        if (active) {
          setData(payload);
          onAssemblyListChange?.(payload.assemblies);
        }
      })
      .catch((reason: unknown) => {
        if (!active) return;
        const message = reason instanceof Error ? reason.message : "Impossible de charger les données de référence.";
        setError(message);
        notify(message);
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [demo, notify, onAssemblyListChange, user]);

  async function refreshData() {
    if (demo || !user) return;
    setError("");
    setLoading(true);
    try {
      const payload = await fetchReferenceData(user);
      setData(payload);
      onAssemblyListChange?.(payload.assemblies);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Impossible de charger les données de référence.";
      setError(message);
      notify(message);
    } finally {
      setLoading(false);
    }
  }
  const assemblyFilter = selectedAssemblyId && selectedAssemblyId !== "all" ? selectedAssemblyId : localAssemblyFilter;

  const assembliesByRegion = useMemo(
    () => data.assemblies.filter((assembly) => assembly.region_id === userForm.regionId),
    [data.assemblies, userForm.regionId],
  );
  const filteredUsers = useMemo(() => {
    const needle = search.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
    return data.users.filter((item) => {
      const text = `${item.full_name} ${item.email} ${item.assembly}`
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
      return (!needle || text.includes(needle))
        && (roleFilter === "all" || item.role === roleFilter)
        && (statusFilter === "all" || item.status === statusFilter)
        && (assemblyFilter === "all" || item.assembly_id === assemblyFilter);
    });
  }, [assemblyFilter, data.users, roleFilter, search, statusFilter]);
  const filteredAssemblies = useMemo(() => {
    const needle = search.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
    return data.assemblies.filter((item) => {
      const text = `${item.name} ${item.region} ${item.id} ${countryName(item.country_code)}`
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
      return (!needle || text.includes(needle))
        && (regionFilter === "all" || item.region_id === regionFilter);
    });
  }, [data.assemblies, regionFilter, search]);
  const selectedAssemblyUsers = selectedAssembly
    ? data.users.filter((item) => item.assembly_id === selectedAssembly.id)
    : [];
  const editingAssemblyUsers = editingAssembly
    ? data.users.filter((item) => item.assembly_id === editingAssembly.id)
    : [];
  const editingAssemblyPastors = editingAssemblyUsers.filter((item) => item.role === "pastor" && item.status === "active");

  function openNewAssembly() {
    setEditingAssembly(null);
    setAssemblyForm({ name: "", regionId: data.regions[0]?.id ?? "", countryCode: "CI", status: "active" });
    setShowAssemblyForm(true);
  }

  function openEditAssembly(assembly: ReferenceAssembly) {
    setEditingAssembly(assembly);
    setAssemblyForm({
      name: assembly.name,
      regionId: assembly.region_id,
      countryCode: assembly.country_code || "CI",
      status: assembly.status === "inactive" ? "inactive" : "active",
    });
    setShowAssemblyForm(true);
  }

  async function submitUserRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    try {
      if (demo) {
        const assembly = data.assemblies.find((item) => item.id === userForm.assemblyId);
        if (!assembly) throw new Error("Sélectionnez une assemblée.");
        const pending: ReferenceUser = {
          id: `demo-request-${Date.now()}`,
          full_name: `${userForm.firstName.trim()} ${userForm.lastName.trim()}`,
          email: userForm.email.trim(),
          role: userForm.role,
          assembly_id: assembly.id,
          assembly: assembly.name,
          status: "pending",
          last_sign_in_at: null,
          phone: userForm.phone.trim(),
          birth_date: userForm.birthDate,
        };
        setData((current) => ({ ...current, users: [...current.users, pending] }));
      } else {
        const response = await fetch("/api/registration", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(userForm),
        });
        const payload = await response.json() as { error?: string };
        if (!response.ok) throw new Error(payload.error ?? "Impossible d’envoyer la demande.");
      }
      setShowUserForm(false);
      setUserForm(emptyUserForm());
      if (!demo) await refreshData();
      notify("Demande créée. Le compte apparaîtra comme « En attente » jusqu’à sa validation.");
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Impossible d’envoyer la demande.";
      setError(message);
      notify(message);
    } finally {
      setSaving(false);
    }
  }

  async function submitAssembly(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    try {
      let saved: ReferenceAssembly;
      if (demo) {
        const region = data.regions.find((item) => item.id === assemblyForm.regionId);
        if (!region) throw new Error("Sélectionnez une région.");
        saved = {
          id: editingAssembly?.id ?? `demo-assembly-${Date.now()}`,
          name: assemblyForm.name.trim(),
          country_code: assemblyForm.countryCode,
          region_id: region.id,
          region: region.name,
          users_count: editingAssembly?.users_count ?? 0,
          status: assemblyForm.status,
        };
        setData((current) => ({
          ...current,
          assemblies: editingAssembly
            ? current.assemblies.map((item) => item.id === saved.id ? saved : item)
            : [...current.assemblies, saved],
        }));
      } else {
        if (!user) throw new Error("Connexion administrateur requise.");
        const response = await authenticatedFetch(user, "/api/admin/reference-data", {
          method: editingAssembly ? "PATCH" : "POST",
          body: JSON.stringify({ ...assemblyForm, id: editingAssembly?.id }),
        });
        const payload = await response.json() as { assembly?: ReferenceAssembly; error?: string };
        if (!response.ok || !payload.assembly) throw new Error(payload.error ?? "Impossible d’enregistrer l’assemblée.");
        saved = payload.assembly;
        await refreshData();
      }
      setShowAssemblyForm(false);
      notify(editingAssembly ? "Assemblée modifiée." : "Assemblée créée.");
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Impossible d’enregistrer l’assemblée.";
      setError(message);
      notify(message);
    } finally {
      setSaving(false);
    }
  }

  return section === "users" ? (
    <section className="reference-page">
      <div className="page-heading heading-with-action">
        <div><span className="eyebrow">DONNÉES DE RÉFÉRENCE</span><h1>Utilisateurs</h1><p>Gérez les comptes utilisateurs et leurs accès aux assemblées.</p></div>
        <button className="button button-primary" onClick={() => { setError(""); setShowUserForm(true); }}><Plus size={17} /> Nouvel utilisateur</button>
      </div>
      <div className="panel reference-toolbar">
        <label className="reference-search"><Search size={18} /><input aria-label="Rechercher un utilisateur" placeholder="Rechercher par nom ou e-mail…" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        <label className="reference-select"><span className="sr-only">Rôle</span><select aria-label="Filtrer par rôle" value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)}><option value="all">Tous les rôles</option>{Object.entries(roleLabels).map(([role, label]) => <option value={role} key={role}>{label}</option>)}</select></label>
        <label className="reference-select"><span className="sr-only">Statut</span><select aria-label="Filtrer par statut" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">Tous les statuts</option><option value="active">Actif</option><option value="pending">En attente</option><option value="suspended">Suspendu</option><option value="missing">Profil incomplet</option></select></label>
        <label className="reference-select reference-assembly-filter"><span className="sr-only">Assemblée</span><select aria-label="Filtrer par assemblée" value={assemblyFilter} onChange={(event) => { setLocalAssemblyFilter(event.target.value); onAssemblyFilterChange?.(event.target.value); }}><option value="all">Toutes les assemblées</option>{data.assemblies.map((assembly) => <option value={assembly.id} key={assembly.id}>{assembly.name}</option>)}</select></label>
        <button className="icon-button" aria-label="Actualiser les utilisateurs" onClick={() => void refreshData()} disabled={loading}><RefreshCw size={18} /></button>
      </div>
      <div className="panel reference-table-panel">
        {error && <div className="reference-error" role="alert">{error}</div>}
        <div className="reference-table-scroll">
          <table className="reference-table">
            <thead><tr><th>Utilisateur</th><th>Rôle</th><th>Statut</th><th>Dernière connexion</th><th>Assemblée</th><th>Actions</th></tr></thead>
            <tbody>{filteredUsers.map((item) => (
              <tr key={`${item.status}-${item.id}`}>
                <td><div className="reference-user-cell"><span className="reference-avatar">{initials(item.full_name)}</span><span><b>{item.full_name}</b><small>{item.email || "E-mail non renseigné"}</small></span></div></td>
                <td><span className="reference-role">{roleLabels[item.role as ReferenceRole] ?? item.role}</span></td>
                <td><span className={`reference-status reference-status-${item.status}`}>{statusLabel(item.status)}</span></td>
                <td>{formatLastSeen(item.last_sign_in_at)}</td>
                <td>{item.assembly}</td>
                <td><button className="reference-detail-button" onClick={() => setSelectedUser(item)} aria-label={`Voir la fiche de ${item.full_name}`}><Eye size={16} /> Détails</button></td>
              </tr>
            ))}</tbody>
          </table>
          {loading && <p className="reference-empty">Chargement des utilisateurs…</p>}
          {!loading && !filteredUsers.length && <p className="reference-empty">Aucun utilisateur ne correspond à ces filtres.</p>}
        </div>
        <div className="reference-table-footer"><span>{filteredUsers.length} utilisateur{filteredUsers.length === 1 ? "" : "s"} affiché{filteredUsers.length === 1 ? "" : "s"}</span><span>Les demandes en attente nécessitent une validation administrative.</span></div>
      </div>
      {showUserForm && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setShowUserForm(false); }}>
        <form className="modal-card reference-modal" onSubmit={submitUserRequest} role="dialog" aria-modal="true" aria-labelledby="new-user-title">
          <div className="modal-head"><div><span className="eyebrow">CRÉATION DE COMPTE</span><h2 id="new-user-title">Nouvel utilisateur</h2></div><button className="icon-button" type="button" aria-label="Fermer" onClick={() => setShowUserForm(false)}><X size={19} /></button></div>
          <p className="reference-modal-intro">La demande sera transmise à l’administration pour validation avant l’activation du compte.</p>
          <div className="reference-form-grid">
            <label className="form-field"><span>Prénom</span><input required minLength={2} maxLength={80} value={userForm.firstName} onChange={(event) => setUserForm((current) => ({ ...current, firstName: event.target.value }))} /></label>
            <label className="form-field"><span>Nom</span><input required minLength={2} maxLength={80} value={userForm.lastName} onChange={(event) => setUserForm((current) => ({ ...current, lastName: event.target.value }))} /></label>
            <label className="form-field"><span>Date de naissance</span><input required type="date" max={new Date().toISOString().slice(0, 10)} value={userForm.birthDate} onChange={(event) => setUserForm((current) => ({ ...current, birthDate: event.target.value }))} /></label>
            <label className="form-field"><span>Téléphone</span><input type="tel" required minLength={7} maxLength={30} value={userForm.phone} onChange={(event) => setUserForm((current) => ({ ...current, phone: event.target.value }))} /></label>
            <label className="form-field form-field-wide"><span>Adresse e-mail</span><input required type="email" maxLength={254} value={userForm.email} onChange={(event) => setUserForm((current) => ({ ...current, email: event.target.value }))} /></label>
            <label className="form-field form-field-wide"><span>Rôle demandé</span><select required value={userForm.role} onChange={(event) => setUserForm((current) => ({ ...current, role: event.target.value as UserRequestForm["role"] }))}><option value="">Choisir un rôle</option>{Object.entries(roleLabels).filter(([role]) => role !== "admin" && role !== "secretary").map(([role, label]) => <option value={role} key={role}>{label}</option>)}</select></label>
            <label className="form-field"><span>Région</span><select required value={userForm.regionId} onChange={(event) => setUserForm((current) => ({ ...current, regionId: event.target.value, assemblyId: "" }))}><option value="">Choisir une région</option>{data.regions.map((region) => <option key={region.id} value={region.id}>{region.name}</option>)}</select></label>
            <label className="form-field"><span>Assemblée</span><select required value={userForm.assemblyId} onChange={(event) => {
              const assembly = data.assemblies.find((item) => item.id === event.target.value);
              setUserForm((current) => ({ ...current, assemblyId: event.target.value, regionId: assembly?.region_id ?? current.regionId }));
            }}><option value="">{userForm.regionId ? "Choisir une assemblée" : "Choisir une assemblée (toutes régions)"}</option>{(userForm.regionId ? assembliesByRegion : data.assemblies).map((assembly) => <option key={assembly.id} value={assembly.id}>{assembly.name}</option>)}</select></label>
          </div>
          <div className="modal-actions"><button className="button button-outline" type="button" onClick={() => setShowUserForm(false)}>Annuler</button><button className="button button-primary" type="submit" disabled={saving}>{saving ? "Envoi…" : "Envoyer pour validation"}</button></div>
        </form>
      </div>}
      {selectedUser && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedUser(null); }}>
        <section className="modal-card reference-modal" role="dialog" aria-modal="true" aria-labelledby="user-detail-title">
          <div className="modal-head"><div><span className="eyebrow">FICHE UTILISATEUR</span><h2 id="user-detail-title">{selectedUser.full_name}</h2></div><button className="icon-button" aria-label="Fermer" onClick={() => setSelectedUser(null)}><X size={19} /></button></div>
          <div className="reference-detail-grid">
            <div><span>Adresse e-mail</span><b>{selectedUser.email || "Non renseignée"}</b></div>
            <div><span>Rôle</span><b>{roleLabels[selectedUser.role as ReferenceRole] ?? selectedUser.role}</b></div>
            <div><span>Statut du compte</span><b>{statusLabel(selectedUser.status)}</b></div>
            <div><span>Assemblée</span><b>{selectedUser.assembly}</b></div>
            <div><span>Téléphone</span><b>{selectedUser.phone || "Non renseigné"}</b></div>
            <div><span>Date de naissance</span><b>{selectedUser.birth_date || "Non renseignée"}</b></div>
            <div><span>Dernière connexion</span><b>{formatLastSeen(selectedUser.last_sign_in_at)}</b></div>
          </div>
        </section>
      </div>}
    </section>
  ) : (
    <section className="reference-page">
      <div className="page-heading heading-with-action">
        <div><span className="eyebrow">DONNÉES DE RÉFÉRENCE</span><h1>Assemblées</h1><p>Consultez et mettez à jour les assemblées et leur rattachement régional.</p></div>
        <button className="button button-primary" onClick={openNewAssembly}><Plus size={17} /> Nouvelle assemblée</button>
      </div>
      <div className="panel reference-toolbar reference-assembly-toolbar">
        <label className="reference-search"><Search size={18} /><input aria-label="Rechercher une assemblée" placeholder="Rechercher par nom ou région…" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        <label className="reference-select"><span className="sr-only">Région</span><select aria-label="Filtrer par région" value={regionFilter} onChange={(event) => setRegionFilter(event.target.value)}><option value="all">Toutes les régions</option>{data.regions.map((region) => <option value={region.id} key={region.id}>{region.name}</option>)}</select></label>
        <button className="icon-button" aria-label="Actualiser les assemblées" onClick={() => void refreshData()} disabled={loading}><RefreshCw size={18} /></button>
      </div>
      {error && <div className="reference-error" role="alert">{error}</div>}
      {loading && <div className="panel reference-empty">Chargement des assemblées…</div>}
      {!loading && filteredAssemblies.length > 0 && <div className="reference-assembly-grid">
        {filteredAssemblies.map((assembly) => {
          const pastors = data.users.filter((item) => item.assembly_id === assembly.id && item.role === "pastor" && item.status === "active");
          return <article className="panel reference-assembly-card" key={assembly.id}>
            <div className="reference-assembly-head"><div className="reference-assembly-title"><h2>{assembly.name}</h2><span className={`reference-assembly-status ${assembly.status === "inactive" ? "reference-assembly-status-suspended" : "reference-assembly-status-active"}`}>{assembly.status === "inactive" && <AlertTriangle size={14} />} {assembly.status === "inactive" ? "Suspendue" : "Active"}</span></div></div>
            <div className="reference-assembly-tags"><span>Assemblée locale</span><code>{assembly.id}</code></div>
            <div className="reference-assembly-country"><span>Pays :</span><CountryFlag code={assembly.country_code} /><b>{countryName(assembly.country_code)}</b></div>
            <div className="reference-assembly-info">
              <span><MapPin size={18} /> {assembly.region}</span>
              <span><UserRound size={18} /> {pastors.length ? pastors.map((item) => item.full_name).join(", ") : "Aucun référent associé"}</span>
              <span><Phone size={18} /> {pastors.map((item) => item.phone).filter(Boolean).join(", ") || "Téléphone non renseigné"}</span>
              <span><Mail size={18} /> {pastors.map((item) => item.email).filter(Boolean).join(", ") || "E-mail non renseigné"}</span>
            </div>
            <div className="reference-assembly-footer"><span><UsersRound size={17} /> {assembly.users_count} utilisateur{assembly.users_count === 1 ? "" : "s"}</span><div>
              <button className="reference-detail-button" onClick={() => onShowAssemblyUsers?.(assembly.id)}><UserRound size={16} /> Référent</button>
              <button className="reference-detail-button" onClick={() => setSelectedAssembly(assembly)}><Eye size={16} /> Détail</button>
              <button className="reference-detail-button" onClick={() => openEditAssembly(assembly)}><Pencil size={16} /> Éditer</button>
            </div></div>
          </article>;
        })}
      </div>}
      {selectedAssembly && <div className="modal-backdrop assembly-detail-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedAssembly(null); }}>
        <section className="assembly-detail-modal" role="dialog" aria-modal="true" aria-labelledby="assembly-detail-title">
          <div className="assembly-detail-header"><div><h2 id="assembly-detail-title">Détail de l’assemblée</h2><p>Informations de l’assemblée locale</p></div><button className="assembly-detail-close" aria-label="Fermer" onClick={() => setSelectedAssembly(null)}><X size={20} /></button></div>
          <div className="assembly-detail-scroll">
            <div className="assembly-detail-grid">
              <div><span>Nom</span><b>{selectedAssembly.name}</b></div>
              <div><span>Pays</span><b><CountryFlag code={selectedAssembly.country_code} /> {countryName(selectedAssembly.country_code)}</b></div>
              <div><span>Région</span><b>{selectedAssembly.region}</b></div>
              <div><span>Identifiant</span><b>{selectedAssembly.id}</b></div>
              <div><span>Statut</span><b>{selectedAssembly.status === "inactive" ? "Suspendue" : "Active"}</b></div>
              <div><span>Comptes utilisateurs</span><b>{selectedAssembly.users_count}</b></div>
              <div><span>Pasteur responsable</span><b>{selectedAssemblyUsers.filter((item) => item.role === "pastor" && item.status === "active").map((item) => item.full_name).join(", ") || "Aucun pasteur associé"}</b></div>
            </div>
            <section className="assembly-related-users">
              <div className="assembly-related-heading"><h3>Utilisateurs de l’assemblée</h3><span>{selectedAssemblyUsers.length}</span></div>
              {selectedAssemblyUsers.length > 0
                ? <div className="assembly-user-list">{selectedAssemblyUsers.map((item) => <article className="assembly-user-card" key={`${item.status}-${item.id}`}>
                  <span className="reference-avatar">{initials(item.full_name)}</span>
                  <span><b>{item.full_name}</b><small>{roleLabels[item.role as ReferenceRole] ?? item.role} · {item.email || "E-mail non renseigné"}</small></span>
                  <span className={`reference-status reference-status-${item.status}`}>{statusLabel(item.status)}</span>
                </article>)}</div>
                : <p className="assembly-users-empty">Aucun utilisateur n’est rattaché à cette assemblée.</p>}
            </section>
          </div>
        </section>
      </div>}
      {!loading && !filteredAssemblies.length && <div className="panel reference-empty">Aucune assemblée ne correspond à ces critères.</div>}
      {showAssemblyForm && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setShowAssemblyForm(false); }}>
        <form className="modal-card reference-modal" onSubmit={submitAssembly} role="dialog" aria-modal="true" aria-labelledby="assembly-form-title">
          <div className="modal-head"><div><span className="eyebrow">DONNÉES DE RÉFÉRENCE</span><h2 id="assembly-form-title">{editingAssembly ? "Modifier l’assemblée" : "Nouvelle assemblée"}</h2></div><button className="icon-button" type="button" aria-label="Fermer" onClick={() => setShowAssemblyForm(false)}><X size={19} /></button></div>
          <p className="reference-modal-intro">Renseignez les informations principales. Les coordonnées du référent et les comptes associés sont affichés en lecture seule.</p>
          <div className="reference-form-grid">
            <label className="form-field"><span>Nom de l’assemblée</span><input required minLength={2} maxLength={120} value={assemblyForm.name} onChange={(event) => setAssemblyForm((current) => ({ ...current, name: event.target.value }))} /></label>
            <label className="form-field"><span>Pays</span><div className="assembly-country-select"><CountryFlag code={assemblyForm.countryCode} /><select required value={assemblyForm.countryCode} onChange={(event) => setAssemblyForm((current) => ({ ...current, countryCode: event.target.value }))}>{countries.map((country) => <option key={country.code} value={country.code}>{country.name}</option>)}</select></div></label>
            <label className="form-field"><span>Région</span><select required value={assemblyForm.regionId} onChange={(event) => setAssemblyForm((current) => ({ ...current, regionId: event.target.value }))}><option value="">Choisir une région</option>{data.regions.map((region) => <option key={region.id} value={region.id}>{region.name}</option>)}</select></label>
            <label className="form-field"><span>Statut</span><select value={assemblyForm.status} onChange={(event) => setAssemblyForm((current) => ({ ...current, status: event.target.value }))}><option value="active">Active</option><option value="inactive">Suspendue</option></select></label>
          </div>
          {editingAssembly && <section className="assembly-edit-details">
            <h3>Informations détaillées</h3>
            <div className="assembly-edit-summary-grid">
              <div><span>Identifiant</span><b>{editingAssembly.id}</b></div>
              <div><span>Type</span><b>Assemblée locale</b></div>
              <div><span>Comptes utilisateurs</span><b>{editingAssembly.users_count}</b></div>
              <div><span>Référent</span><b>{editingAssemblyPastors.map((item) => item.full_name).join(", ") || "Aucun référent associé"}</b></div>
              <div><span>Téléphone du référent</span><b>{editingAssemblyPastors.map((item) => item.phone).filter(Boolean).join(", ") || "Non renseigné"}</b></div>
              <div><span>E-mail du référent</span><b>{editingAssemblyPastors.map((item) => item.email).filter(Boolean).join(", ") || "Non renseigné"}</b></div>
            </div>
            <div className="assembly-edit-user-heading">Utilisateurs associés <span>{editingAssemblyUsers.length}</span></div>
            {editingAssemblyUsers.length > 0
              ? <div className="assembly-edit-user-list">{editingAssemblyUsers.map((item) => <div className="assembly-edit-user" key={`${item.status}-${item.id}`}><span className="reference-avatar">{initials(item.full_name)}</span><span><b>{item.full_name}</b><small>{roleLabels[item.role as ReferenceRole] ?? item.role} · {item.email || "E-mail non renseigné"}</small></span><span className={`reference-status reference-status-${item.status}`}>{statusLabel(item.status)}</span></div>)}</div>
              : <p className="assembly-edit-empty">Aucun utilisateur n’est rattaché à cette assemblée.</p>}
          </section>}
          <div className="modal-actions"><button className="button button-outline" type="button" onClick={() => setShowAssemblyForm(false)}>Annuler</button><button className="button button-primary" type="submit" disabled={saving}>{saving ? "Enregistrement…" : editingAssembly ? "Enregistrer" : "Créer l’assemblée"}</button></div>
        </form>
      </div>}
    </section>
  );
}
