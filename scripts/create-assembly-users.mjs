import { randomBytes } from "node:crypto";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const assembliesToProvision = [
  { id: "assembly-jerusalem", slug: "jerusalem", expectedName: "Assemblée Jérusalem" },
  { id: "assembly-victoire", slug: "victoire", expectedName: "Assemblée La Victoire" },
  { id: "assembly-macedoine", slug: "macedoine", expectedName: "Assemblée La Macédoine" },
  { id: "assembly-jesus-sauve", slug: "jesus-sauve", expectedName: "Assemblée Jésus Sauve" },
];
const roles = [
  { id: "pastor", slug: "pasteur", label: "Pasteur" },
  { id: "treasurer", slug: "tresorier", label: "Trésorier" },
  { id: "cac", slug: "commissaire", label: "Commissaire aux comptes" },
];
const seedBatch = "epm-assembly-role-accounts-v1";

function assertEnvironment() {
  const rawServiceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  const publicProjectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!rawServiceAccount || !publicProjectId) {
    throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON et NEXT_PUBLIC_FIREBASE_PROJECT_ID sont requis dans .env.local.");
  }
  const serviceAccount = JSON.parse(rawServiceAccount);
  if (serviceAccount.project_id !== publicProjectId) {
    throw new Error("Le compte de service et la configuration Firebase publique ciblent des projets différents.");
  }
  return publicProjectId;
}

async function findAuthUserByEmail(auth, email) {
  try {
    return await auth.getUserByEmail(email);
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "auth/user-not-found") {
      return null;
    }
    throw error;
  }
}

async function main() {
  const projectId = assertEnvironment();
  const app = getApps()[0] ?? initializeApp({
    credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON)),
    projectId,
  });
  const auth = getAuth(app);
  const firestore = getFirestore(app);
  const accountSpecs = assembliesToProvision.flatMap((assembly) =>
    roles.map((role) => ({
      ...assembly,
      role,
      email: `${role.slug}.${assembly.slug}@epm-life.invalid`,
      fullName: `${role.label} — ${assembly.expectedName}`,
    })),
  );
  const assemblyDocuments = await Promise.all(assembliesToProvision.map(({ id }) =>
    firestore.collection("assemblies").doc(id).get(),
  ));
  for (let index = 0; index < assemblyDocuments.length; index += 1) {
    const assemblyDocument = assemblyDocuments[index];
    const expected = assembliesToProvision[index];
    if (!assemblyDocument.exists
      || assemblyDocument.get("name") !== expected.expectedName
      || typeof assemblyDocument.get("region_id") !== "string"
      || !assemblyDocument.get("region_id")) {
      throw new Error(`L’assemblée attendue « ${expected.expectedName} » est absente ou son identifiant ne correspond pas (${expected.id}). Aucun compte n’a été créé.`);
    }
  }

  const existingAccounts = await Promise.all(accountSpecs.map(async (spec) => ({
    spec,
    account: await findAuthUserByEmail(auth, spec.email),
  })));
  for (const { spec, account } of existingAccounts) {
    if (!account) continue;
    const profile = await firestore.collection("users").doc(account.uid).get();
    if (!profile.exists
      || profile.get("seed_batch") !== seedBatch
      || profile.get("role") !== spec.role.id
      || profile.get("assembly_id") !== spec.id) {
      throw new Error(`Le compte technique ${spec.email} existe déjà mais ne correspond pas à cette création. Aucun nouveau compte n’a été créé.`);
    }
  }

  console.log(`Projet Firebase ciblé : ${projectId}`);
  console.log(`Assemblées vérifiées : ${assembliesToProvision.map(({ expectedName }) => expectedName).join(", ")}`);
  if (process.argv.includes("--dry-run")) {
    const newAccounts = existingAccounts.filter(({ account }) => !account).length;
    console.log(`Vérification terminée : ${newAccounts} compte(s) à créer sur ${accountSpecs.length}; aucun changement effectué.`);
    return;
  }

  const credentials = [];
  for (const { spec, account: existingAccount } of existingAccounts) {
    if (existingAccount) {
      console.log(`Compte déjà présent, inchangé : ${spec.fullName}.`);
      continue;
    }

    const identifier = `EPM-${randomBytes(6).toString("hex").toUpperCase()}`;
    const username = `${spec.role.slug}.${spec.slug}.${randomBytes(4).toString("hex")}`;
    const password = randomBytes(18).toString("base64url");
    const account = await auth.createUser({
      email: spec.email,
      password,
      displayName: spec.fullName,
      emailVerified: false,
    });
    const assembly = assemblyDocuments.find((document) => document.id === spec.id);
    const profileRef = firestore.collection("users").doc(account.uid);
    const identifierClaimRef = firestore.collection("login_credentials").doc(`identifier_${identifier}`);
    const usernameClaimRef = firestore.collection("login_credentials").doc(`username_${username}`);

    try {
      await firestore.runTransaction(async (transaction) => {
        const [profile, identifierClaim, usernameClaim] = await Promise.all([
          transaction.get(profileRef),
          transaction.get(identifierClaimRef),
          transaction.get(usernameClaimRef),
        ]);
        if (profile.exists || identifierClaim.exists || usernameClaim.exists) {
          throw new Error("Collision de profil ou d’identifiants. Relancez le script.");
        }
        const now = new Date().toISOString();
        transaction.create(profileRef, {
          full_name: spec.fullName,
          first_name: spec.role.label,
          last_name: spec.expectedName,
          email: spec.email,
          phone: null,
          role: spec.role.id,
          assembly_id: spec.id,
          region_id: assembly.get("region_id"),
          login_identifier: identifier,
          username,
          must_change_credentials: true,
          seed_batch: seedBatch,
          created_at: now,
        });
        transaction.create(identifierClaimRef, { firebase_uid: account.uid, type: "identifier" });
        transaction.create(usernameClaimRef, { firebase_uid: account.uid, type: "username" });
      });
    } catch (error) {
      await auth.deleteUser(account.uid);
      throw error;
    }

    const created = {
      assembly: spec.expectedName,
      role: spec.role.label,
      identifier,
      username,
      password,
    };
    credentials.push(created);
    console.log(JSON.stringify(created));
  }
  console.log(`Création terminée. Nouveaux comptes : ${credentials.length} / ${accountSpecs.length}.`);
}

main().catch((error) => {
  console.error("Échec de la création des comptes d’assemblée :", error);
  process.exitCode = 1;
});
