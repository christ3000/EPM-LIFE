import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { verifyFirebaseToken } from "@/lib/firebase-admin";

export type AppRole = "admin" | "regional_pastor" | "treasurer" | "pastor" | "cac" | "movement_leader" | "secretary";
export type AppUser = {
  firebase_uid: string;
  full_name: string;
  role: AppRole;
  assembly_id: string | null;
  region_id?: string | null;
};

export class ApiError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

const ERROR_NO_STORE_HEADERS = {
  "cache-control": "no-store, no-cache, must-revalidate, private",
  pragma: "no-cache",
};

const VALID_ROLES = new Set<AppRole>([
  "admin",
  "regional_pastor",
  "treasurer",
  "pastor",
  "cac",
  "movement_leader",
  "secretary",
]);

function isSafeId(id: string): boolean {
  return Boolean(id) && id.length <= 120 && !id.includes("/") && id !== "." && id !== ".." && !/^__.*__$/.test(id);
}

export async function requireUser(request: NextRequest): Promise<AppUser> {
  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) {
    throw new ApiError("Connexion requise.", 401);
  }

  let decoded;
  try {
    decoded = await verifyFirebaseToken(authorization.slice(7));
  } catch (error) {
    const code = typeof error === "object" && error !== null && "code" in error
      ? String(error.code)
      : "";
    if ([
      "auth/argument-error",
      "auth/id-token-expired",
      "auth/id-token-revoked",
      "auth/invalid-argument",
      "auth/invalid-id-token",
      "auth/user-disabled",
      "auth/user-not-found",
    ].includes(code)) {
      throw new ApiError("Session invalide ou expirée.", 401);
    }
    throw error;
  }

  const profile = await db.collection("users").doc(decoded.uid).get();
  if (!profile.exists) throw new ApiError("Aucun profil EPM n’est associé à ce compte.", 403);
  const profileData = profile.data() ?? {};
  const role = String(profileData.role ?? "") as AppRole;
  if (!VALID_ROLES.has(role)) {
    throw new ApiError("Le rôle associé à ce compte est invalide.", 403);
  }

  let regionId = typeof profileData.region_id === "string" ? profileData.region_id : null;
  const assignedAssemblyId = typeof profileData.assembly_id === "string" ? profileData.assembly_id.trim() : "";

  if (assignedAssemblyId && !isSafeId(assignedAssemblyId)) {
    throw new ApiError("L’assemblée associée à ce profil est invalide.", 403);
  }

  if (assignedAssemblyId && role !== "admin") {
    const assignedAssembly = await db.collection("assemblies").doc(assignedAssemblyId).get();
    if (!assignedAssembly.exists && role !== "regional_pastor") {
      throw new ApiError("L’assemblée associée à votre profil est introuvable.", 403);
    }
    if (assignedAssembly.exists && assignedAssembly.get("status") === "inactive" && role !== "regional_pastor") {
      throw new ApiError("Votre assemblée est temporairement suspendue.", 403);
    }
    if (!regionId && role === "regional_pastor" && assignedAssembly.exists && typeof assignedAssembly.get("region_id") === "string") {
      regionId = assignedAssembly.get("region_id");
    }
  }

  return {
    firebase_uid: decoded.uid,
    ...profileData,
    role,
    assembly_id: assignedAssemblyId || null,
    region_id: regionId,
  } as AppUser;
}

export function requireRole(user: AppUser, roles: AppRole[]) {
  if (!roles.includes(user.role)) throw new ApiError("Action non autorisée.", 403);
}

export async function resolveAssemblyScope(request: NextRequest, user: AppUser) {
  const requestedAssemblyId = request.nextUrl.searchParams.get("assemblyId")?.trim() ?? "";
  if (user.role === "admin" || user.role === "regional_pastor") {
    if (!isSafeId(requestedAssemblyId)) {
      throw new ApiError("Choisissez une assemblée valide pour consulter ses données.", 400);
    }
    const assembly = await db.collection("assemblies").doc(requestedAssemblyId).get();
    if (!assembly.exists) throw new ApiError("Assemblée introuvable.", 404);
    if (user.role === "regional_pastor") {
      if (!user.region_id) throw new ApiError("Aucune région n’est associée à votre profil.", 403);
      if (assembly.get("region_id") !== user.region_id) {
        throw new ApiError("Vous ne pouvez consulter que les assemblées de votre région.", 403);
      }
      if (assembly.get("status") === "inactive") {
        throw new ApiError("Cette assemblée est temporairement suspendue.", 403);
      }
    }
    return requestedAssemblyId;
  }

  if (!user.assembly_id || !isSafeId(user.assembly_id)) {
    throw new ApiError("Aucune assemblée n’est associée à votre profil.", 403);
  }
  if (requestedAssemblyId && requestedAssemblyId !== user.assembly_id) {
    throw new ApiError("Vous ne pouvez consulter que les données de votre assemblée.", 403);
  }
  return user.assembly_id;
}

export function jsonError(error: unknown) {
  if (error instanceof ApiError) {
    return Response.json({ error: error.message }, { status: error.status, headers: ERROR_NO_STORE_HEADERS });
  }
  console.error("Erreur API EPM:", error);
  return Response.json(
    { error: "Une erreur est survenue. Réessayez plus tard." },
    { status: 500, headers: ERROR_NO_STORE_HEADERS },
  );
}
