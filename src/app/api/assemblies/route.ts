import { type NextRequest } from "next/server";
import { ApiError, jsonError, requireUser } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { jsonNoStore } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const user = await requireUser(request);
    const [assembliesSnapshot, regionsSnapshot] = await Promise.all([
      db.collection("assemblies").get(),
      db.collection("regions").get(),
    ]);
    const regions = new Map(regionsSnapshot.docs.map((region) => [region.id, String(region.get("name") ?? "")]));
    const canViewAll = user.role === "admin";
    if (user.role === "regional_pastor" && !user.region_id) {
      throw new ApiError("Aucune région n’est associée à votre profil.", 403);
    }
    if (!canViewAll && user.role !== "regional_pastor" && !user.assembly_id) {
      throw new ApiError("Aucune assemblée n’est associée à votre profil.", 403);
    }

    const assemblies = assembliesSnapshot.docs
      .filter((assembly) => canViewAll
        || (user.role === "regional_pastor"
          ? assembly.get("region_id") === user.region_id && assembly.get("status") !== "inactive"
          : assembly.id === user.assembly_id))
      .map((assembly) => ({
        id: assembly.id,
        name: String(assembly.get("name") ?? "Assemblée"),
        region_id: String(assembly.get("region_id") ?? ""),
        region: regions.get(String(assembly.get("region_id") ?? "")) ?? "",
      }))
      .sort((a, b) => a.name.localeCompare(b.name, "fr"));

    if (user.role !== "admin" && assemblies.length === 0) {
      throw new ApiError(
        user.role === "regional_pastor"
          ? "Aucune assemblée accessible n’est associée à votre région."
          : "L’assemblée associée à votre profil est introuvable.",
        403,
      );
    }
    return jsonNoStore({ assemblies });
  } catch (error) {
    return jsonError(error);
  }
}
