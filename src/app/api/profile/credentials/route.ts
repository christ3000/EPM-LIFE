import { type NextRequest } from "next/server";
import { z } from "zod";
import { ApiError, jsonError, requireUser } from "@/lib/api-auth";
import { db, nowIso } from "@/lib/db";
import { updateFirebaseUserPassword } from "@/lib/firebase-admin";
import { jsonNoStore } from "@/lib/security";

export const dynamic = "force-dynamic";

const credentialsSchema = z.object({
  username: z.string()
    .trim()
    .min(3)
    .max(64)
    .regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{1,62}[a-zA-Z0-9]$/)
    .transform((value) => value.toLowerCase())
    .optional(),
  newPassword: z.string().min(12).max(256).optional(),
  markOnboardingComplete: z.boolean().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const user = await requireUser(request);
    const parsed = credentialsSchema.safeParse(await request.json());
    if (!parsed.success) {
      const hasPasswordIssue = parsed.error.issues.some((issue) => issue.path.includes("newPassword"));
      if (hasPasswordIssue) {
        throw new ApiError("Le nouveau mot de passe doit contenir au moins 12 caractères.");
      }
      throw new ApiError("Le nom d’utilisateur doit contenir 3 à 64 lettres, chiffres, points, tirets ou tirets bas.");
    }

    const { username, newPassword, markOnboardingComplete } = parsed.data;
    if (!username && !newPassword && !markOnboardingComplete) {
      throw new ApiError("Aucune modification demandée.");
    }

    const profileRef = db.collection("users").doc(user.firebase_uid);
    const snapshot = await profileRef.get();
    if (!snapshot.exists) throw new ApiError("Le profil de ce compte est introuvable.", 404);

    const isFirstLoginPending = snapshot.get("must_change_credentials") === true;
    if (newPassword && !isFirstLoginPending) {
      throw new ApiError("Utilisez la section Sécurité du compte avec votre mot de passe actuel pour modifier le mot de passe.", 403);
    }

    const shouldCompleteOnboarding = Boolean(markOnboardingComplete || (isFirstLoginPending && newPassword));
    let finalUsername = String(snapshot.get("username") ?? "").trim().toLowerCase();

    if (username && username !== finalUsername) {
      const nextClaimRef = db.collection("login_credentials").doc(`username_${username}`);
      await db.runTransaction(async (transaction) => {
        const profile = await transaction.get(profileRef);
        if (!profile.exists) throw new ApiError("Le profil de ce compte est introuvable.", 404);
        const currentUsername = String(profile.get("username") ?? "").trim().toLowerCase();
        if (currentUsername === username) {
          if (shouldCompleteOnboarding) {
            transaction.update(profileRef, {
              must_change_credentials: false,
              credentials_changed_at: nowIso(),
            });
          }
          finalUsername = currentUsername;
          return;
        }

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
        const updates: Record<string, unknown> = { username };
        if (shouldCompleteOnboarding) {
          updates.must_change_credentials = false;
          updates.credentials_changed_at = nowIso();
        }
        transaction.update(profileRef, updates);
        finalUsername = username;
      });
    } else if (shouldCompleteOnboarding) {
      await profileRef.update({
        must_change_credentials: false,
        credentials_changed_at: nowIso(),
      });
    }

    if (newPassword) {
      await updateFirebaseUserPassword(user.firebase_uid, newPassword);
    }

    return jsonNoStore({
      username: finalUsername,
      must_change_credentials: shouldCompleteOnboarding ? false : isFirstLoginPending,
      passwordUpdated: Boolean(newPassword),
    });
  } catch (error) {
    return jsonError(error);
  }
}
