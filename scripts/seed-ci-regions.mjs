import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const coteDIvoireRegions = [
  { id: "district-abidjan", name: "District Autonome d’Abidjan" },
  { id: "district-yamoussoukro", name: "District Autonome de Yamoussoukro" },
  { id: "region-agneby-tiassa", name: "Agnéby-Tiassa" },
  { id: "region-bafing", name: "Bafing" },
  { id: "region-bagoue", name: "Bagoué" },
  { id: "region-belier", name: "Bélier" },
  { id: "region-bere", name: "Béré" },
  { id: "region-bounkani", name: "Bounkani" },
  { id: "region-cavally", name: "Cavally" },
  { id: "region-folon", name: "Folon" },
  { id: "region-gbeke", name: "Gbêkê" },
  { id: "region-gbokle", name: "Gbôklé" },
  { id: "region-goh", name: "Gôh" },
  { id: "region-gontougo", name: "Gontougo" },
  { id: "region-grands-ponts", name: "Grands-Ponts" },
  { id: "region-guemon", name: "Guémon" },
  { id: "region-hambol", name: "Hambol" },
  { id: "region-haut-sassandra", name: "Haut-Sassandra" },
  { id: "region-iffou", name: "Iffou" },
  { id: "region-indenie-djuablin", name: "Indénié-Djuablin" },
  { id: "region-kabadougou", name: "Kabadougou" },
  { id: "region-loh-djiboua", name: "Lôh-Djiboua" },
  { id: "region-marahoue", name: "Marahoué" },
  { id: "region-me", name: "La Mé" },
  { id: "region-moronou", name: "Moronou" },
  { id: "region-nawa", name: "Nawa" },
  { id: "region-nzi", name: "N’Zi" },
  { id: "region-poro", name: "Poro" },
  { id: "region-san-pedro", name: "San-Pédro" },
  { id: "region-sud-comoe", name: "Sud-Comoé" },
  { id: "region-tchologo", name: "Tchologo" },
  { id: "region-tonkpi", name: "Tonkpi" },
  { id: "region-worodougou", name: "Worodougou" },
];

const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
if (!serviceAccountJson) {
  console.error("FIREBASE_SERVICE_ACCOUNT_JSON est requis. Exécutez avec : node --env-file=.env.local scripts/seed-ci-regions.mjs");
  process.exitCode = 1;
} else {
  const app = getApps()[0] ?? initializeApp({ credential: cert(JSON.parse(serviceAccountJson)) });
  const firestore = getFirestore(app);
  const timestamp = new Date().toISOString();

  for (const region of coteDIvoireRegions) {
    await firestore.collection("regions").doc(region.id).set(
      { name: region.name, country: "CI", created_at: timestamp },
      { merge: true },
    );
  }
  console.log(`${coteDIvoireRegions.length} régions et districts autonomes de Côte d’Ivoire enregistrés dans Firestore.`);
}
