import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

export function getAdminApp(): App {
  const existing = getApps()[0];
  if (existing) return existing;

  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON n’est pas configuré.");
  return initializeApp({ credential: cert(JSON.parse(raw)) });
}

function getAdminAuth() {
  return getAuth(getAdminApp());
}

export async function verifyFirebaseToken(token: string) {
  return getAdminAuth().verifyIdToken(token, true);
}

export async function createFirebaseCustomToken(uid: string) {
  return getAdminAuth().createCustomToken(uid);
}

export async function createApprovedFirebaseUser(email: string, password: string, displayName: string) {
  return getAdminAuth().createUser({ email, password, displayName, emailVerified: false });
}

export async function firebaseUserByEmail(email: string) {
  try {
    return await getAdminAuth().getUserByEmail(email);
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "auth/user-not-found") {
      return null;
    }
    throw error;
  }
}

export async function deleteFirebaseUser(uid: string) {
  await getAdminAuth().deleteUser(uid);
}

export async function updateFirebaseUserPassword(uid: string, password: string) {
  await getAdminAuth().updateUser(uid, { password });
}
