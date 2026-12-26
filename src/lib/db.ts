import { getFirestore, type DocumentData, type Firestore, type Query, type QuerySnapshot } from "firebase-admin/firestore";
import { getAdminApp } from "@/lib/firebase-admin";

let firestore: Firestore | undefined;

function getDb() {
  firestore ??= getFirestore(getAdminApp());
  return firestore;
}

export const db = new Proxy({} as Firestore, {
  get(_target, property) {
    const instance = getDb();
    const value = Reflect.get(instance, property, instance);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});

export function documents<T extends DocumentData = DocumentData>(snapshot: QuerySnapshot<T>) {
  return snapshot.docs.map((document) => ({ id: document.id, ...document.data() }));
}

export async function collectionDocuments<T extends DocumentData = DocumentData>(query: Query<T>) {
  return documents(await query.get());
}

export function byAssembly(collection: string, assemblyId: string | null) {
  const ref = db.collection(collection);
  return assemblyId ? ref.where("assembly_id", "==", assemblyId) : ref;
}

export function monthKey(date: string) {
  return date.slice(0, 7);
}

export function nowIso() {
  return new Date().toISOString();
}

