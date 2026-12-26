import { type NextRequest } from "next/server";
import { z } from "zod";
import { ApiError, jsonError } from "@/lib/api-auth";
import { createFirebaseCustomToken } from "@/lib/firebase-admin";
import { db } from "@/lib/db";
import { checkRateLimit, getClientIp, jsonNoStore, rateLimitResponse } from "@/lib/security";

export const dynamic = "force-dynamic";

const loginSchema = z.object({
  identifier: z.string().trim().min(1).max(40).transform((value) => value.toUpperCase()),
  username: z.string().trim().min(1).max(64).transform((value) => value.toLowerCase()),
  password: z.string().min(1).max(256),
});

export async function POST(request: NextRequest) {
  try {
    const clientIp = getClientIp(request);
    const ipLimit = checkRateLimit(`login:ip:${clientIp}`, 15, 15 * 60 * 1000);
    if (!ipLimit.allowed) {
      return rateLimitResponse(ipLimit.retryAfterSec, "Trop de tentatives de connexion. Réessayez plus tard.");
    }
    const parsed = loginSchema.safeParse(await request.json());
    if (!parsed.success) throw new ApiError("Identifiant, nom d’utilisateur ou mot de passe incorrect.", 401);
    const { identifier, username, password } = parsed.data;
    const accountLimit = checkRateLimit(`login:acct:${clientIp}:${identifier}`, 6, 15 * 60 * 1000);
    if (!accountLimit.allowed) {
      return rateLimitResponse(accountLimit.retryAfterSec, "Trop de tentatives sur ce compte. Réessayez plus tard.");
    }
    const profileSnapshot = await db.collection("users")
      .where("login_identifier", "==", identifier)
      .limit(1)
      .get();
    const profile = profileSnapshot.docs[0];
    if (!profile || String(profile.get("username")).toLowerCase() !== username) {
      throw new ApiError("Identifiant, nom d’utilisateur ou mot de passe incorrect.", 401);
    }
    const role = String(profile.get("role") ?? "");
    const assemblyId = typeof profile.get("assembly_id") === "string" ? profile.get("assembly_id").trim() : "";
    if (role !== "admin" && role !== "regional_pastor" && assemblyId && !assemblyId.includes("/")) {
      const assembly = await db.collection("assemblies").doc(assemblyId).get();
      if (!assembly.exists || assembly.get("status") === "inactive") {
        throw new ApiError("Votre assemblée est temporairement suspendue. Contactez l’administrateur.", 403);
      }
    }

    const email = profile.get("email");
    const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
    if (typeof email !== "string" || !apiKey) {
      throw new ApiError("Le service de connexion n’est pas correctement configuré.", 503);
    }

    const authResponse = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password, returnSecureToken: true }),
        cache: "no-store",
      },
    );
    const authPayload = await authResponse.json() as {
      localId?: string;
      error?: { message?: string };
    };
    if (!authResponse.ok || authPayload.localId !== profile.id) {
      const authError = authPayload.error?.message ?? "";
      if (authError === "API_KEY_INVALID" || authError === "PROJECT_NOT_FOUND") {
        throw new ApiError("Le service de connexion n’est pas correctement configuré.", 503);
      }
      if (!authResponse.ok && authResponse.status >= 500) {
        throw new ApiError("Le service de connexion est temporairement indisponible.", 502);
      }
      throw new ApiError("Identifiant, nom d’utilisateur ou mot de passe incorrect.", 401);
    }

    const customToken = await createFirebaseCustomToken(profile.id);
    return jsonNoStore({ customToken });
  } catch (error) {
    return jsonError(error);
  }
}
