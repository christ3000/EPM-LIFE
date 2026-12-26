import { type NextRequest } from "next/server";
import { jsonError, requireUser } from "@/lib/api-auth";
import { jsonNoStore } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const user = await requireUser(request);
    return jsonNoStore({ profile: user });
  } catch (error) {
    return jsonError(error);
  }
}
