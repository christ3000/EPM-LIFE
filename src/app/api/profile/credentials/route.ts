import { type NextRequest } from "next/server";
import { z } from "zod";
import { ApiError, jsonError, requireUser } from "@/lib/api-auth";
import { db } from "@/lib/db";
import { jsonNoStore } from "@/lib/security";

export const dynamic = "force-dynamic";

const usernameSchema = z.object({
  username: z.string()
    .trim()
    .min(3)
    .max(64)
    .regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{1,62}[a-zA-Z0-9]$/)
    .transform((value) => value.toLowerCase()),
});

export async function POST(request: NextRequest) {
  try {
    const user = await requireUser(request);
    const parsed = usernameSchema.safeParse(await request.json());
    if (!parsed.success) throw new ApiError("Le nom d’utilisateur doit contenir 3 à 64 lettres, chiffres, points, tirets ou tirets bas.");
    const { username } = parsed.data;
    const profileRef = db.collection("users").doc(user.firebase_uid);
    const nextClaimRef = db.collection("login_credentials").doc(`username_${username}`);

    await db.runTransaction(async (transaction) => {
      const profile = await transaction.get(profileRef);
      if (!profile.exists) throw new ApiError("Le profil de ce compte est introuvable.", 404);
      const currentUsername = String(profile.get("username") ?? "").trim().toLowerCase();
      if (currentUsername === username) return;

      const currentClaimRef = currentUsername
        ? db.collection("login_credentials").doc(`username_${currentUsername}`)
        : null;
      const [nextClaim, currentClaim] = await Promise.all([
        transaction.get(nextClaimRef),
        currentClaimRef ? transaction.get(currentClaimRef) : Promise.resolve(null),
      ]);
      if (nextClaim.exists && nextClaim.get("firebase_uid") !== user.firebase_uid) {
        throw new ApiError("Ce nom d’utilisateur est déjà utilisé.", 409);
      }

      transaction.set(nextClaimRef, { firebase_uid: user.firebase_uid, type: "username" });
      if (currentClaimRef && currentClaim?.exists && currentClaim.get("firebase_uid") === user.firebase_uid) {
        transaction.delete(currentClaimRef);
      }
      transaction.update(profileRef, { username });
    });

    return jsonNoStore({ username });
  } catch (error) {
    return jsonError(error);
  }
}
