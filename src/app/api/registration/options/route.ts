import { type NextRequest } from "next/server";
import { jsonError } from "@/lib/api-auth";
import { collectionDocuments, db } from "@/lib/db";
import { checkRateLimit, getClientIp, jsonNoStore, rateLimitResponse } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const clientIp = getClientIp(request);
    const limit = checkRateLimit(`reg-options:ip:${clientIp}`, 60, 60 * 1000);
    if (!limit.allowed) {
      return rateLimitResponse(limit.retryAfterSec);
    }
    const [regions, assemblies] = await Promise.all([
      collectionDocuments(db.collection("regions")),
      collectionDocuments(db.collection("assemblies")),
    ]);
    regions.sort((a, b) => a.name.localeCompare(b.name, "fr"));
    const activeAssemblies = assemblies.filter((assembly) => assembly.status !== "inactive");
    activeAssemblies.sort((a, b) => a.name.localeCompare(b.name, "fr"));
    return jsonNoStore({
      regions: regions.map(({ id, name }) => ({ id, name })),
      assemblies: activeAssemblies.map(({ id, region_id, name }) => ({ id, region_id, name })),
    });
  } catch (error) {
    return jsonError(error);
  }
}
