"use client";

import { getApp, getApps, initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
};

export const hasFirebaseConfig = Boolean(
  firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId && firebaseConfig.appId,
);

const firebaseApp = hasFirebaseConfig
  ? getApps().length
    ? getApp()
    : initializeApp(firebaseConfig)
  : null;

export const firebaseAuth = firebaseApp ? getAuth(firebaseApp) : null;
export const firebaseDb = firebaseApp ? getFirestore(firebaseApp) : null;

export async function uploadReceipt(file: File, idToken: string) {
  if (!["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(file.type)) {
    throw new Error("Le justificatif doit être une image (JPG, PNG, WEBP) ou un PDF.");
  }
  if (file.size > 8 * 1024 * 1024) {
    throw new Error("Le justificatif ne peut pas dépasser 8 Mo.");
  }

  const formData = new FormData();
  formData.append("file", file);

  const response = await fetch("/api/treasury/receipts", {
    method: "POST",
    headers: {
      authorization: `Bearer ${idToken}`,
    },
    body: formData,
  });

  const payload = await response.json().catch(() => ({})) as { receiptUrl?: string; error?: string };
  if (!response.ok || !payload.receiptUrl) {
    throw new Error(payload.error ?? "Impossible d’envoyer la pièce justificative.");
  }

  return payload.receiptUrl;
}
