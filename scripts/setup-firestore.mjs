import { randomBytes } from "node:crypto";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

async function getExistingAuthUser(auth, email) {
  try {
    return await auth.getUserByEmail(email);
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "auth/user-not-found") {
      return null;
    }
    throw error;
  }
}

async function findOrCreateAuthUser(auth, email, password, displayName) {
  const existing = await getExistingAuthUser(auth, email);
  if (existing) return existing;
  if (!password || password.length < 12) {
    throw new Error(`Définissez un mot de passe temporaire d’au moins 12 caractères pour ${email} dans .env.local.`);
  }
  return auth.createUser({ email, password, displayName, emailVerified: false });
}

async function ensureLoginCredentials(firestore, uid) {
  const userRef = firestore.collection("users").doc(uid);
  const existing = await userRef.get();
  const existingIdentifier = existing.get("login_identifier");
  const existingUsername = existing.get("username");
  if (typeof existingIdentifier === "string" && typeof existingUsername === "string") {
    return { identifier: existingIdentifier, username: existingUsername };
  }

  const profile = existing.data() ?? {};
  const nameSlug = String(profile.full_name ?? "membre")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ".")
    .replace(/^\.+|\.+$/g, "")
    .slice(0, 32)
    .replace(/\.$/, "");
  const identifier = `EPM-${randomBytes(12).toString("hex").toUpperCase()}`;
  const username = `${nameSlug || "membre"}.${randomBytes(8).toString("hex")}`;
  const identifierClaimRef = firestore.collection("login_credentials").doc(`identifier_${identifier}`);
  const usernameClaimRef = firestore.collection("login_credentials").doc(`username_${username}`);
  let credentials = { identifier, username };

  await firestore.runTransaction(async (transaction) => {
    const [current, identifierClaim, usernameClaim] = await Promise.all([
      transaction.get(userRef),
      transaction.get(identifierClaimRef),
      transaction.get(usernameClaimRef),
    ]);
    if (!current.exists) throw new Error(`Le profil Firebase ${uid} est introuvable.`);
    if (typeof current.get("login_identifier") === "string" && typeof current.get("username") === "string") {
      credentials = {
        identifier: current.get("login_identifier"),
        username: current.get("username"),
      };
      return;
    }
    if (identifierClaim.exists || usernameClaim.exists) {
      throw new Error("Collision lors de la génération d’identifiants. Relancez firebase:setup.");
    }
    transaction.set(userRef, { login_identifier: identifier, username }, { merge: true });
    transaction.create(identifierClaimRef, { firebase_uid: uid, type: "identifier" });
    transaction.create(usernameClaimRef, { firebase_uid: uid, type: "username" });
  });
  return credentials;
}

const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
if (!serviceAccountJson) {
  console.error("FIREBASE_SERVICE_ACCOUNT_JSON est requis. Configurez .env.local avec le compte de service Firebase.");
  process.exitCode = 1;
} else {
  try {
    const app = getApps()[0] ?? initializeApp({ credential: cert(JSON.parse(serviceAccountJson)) });
    const firestore = getFirestore(app);
    const auth = getAuth(app);
    const adminAccount = process.env.FIREBASE_ADMIN_UID
      ? await auth.getUser(process.env.FIREBASE_ADMIN_UID)
      : process.env.EPM_ADMIN_EMAIL
        ? await getExistingAuthUser(auth, process.env.EPM_ADMIN_EMAIL.toLowerCase())
        : null;
    const treasurerAccount = process.env.EPM_TREASURER_EMAIL
      ? await getExistingAuthUser(auth, process.env.EPM_TREASURER_EMAIL.toLowerCase())
      : null;
    if (process.env.EPM_ADMIN_EMAIL && !adminAccount && (!process.env.EPM_INITIAL_ADMIN_PASSWORD || process.env.EPM_INITIAL_ADMIN_PASSWORD.length < 12)) {
      throw new Error("Définissez un mot de passe temporaire d’au moins 12 caractères pour le compte administrateur dans .env.local.");
    }
    if (process.env.EPM_TREASURER_EMAIL && !treasurerAccount && (!process.env.EPM_INITIAL_TREASURER_PASSWORD || process.env.EPM_INITIAL_TREASURER_PASSWORD.length < 12)) {
      throw new Error("Définissez un mot de passe temporaire d’au moins 12 caractères pour le compte trésorerie dans .env.local.");
    }
    const timestamp = new Date().toISOString();
    const regions = [
      { id: "region-sud", name: "Région Sud" },
      { id: "region-nord", name: "Région Nord" },
    ];
    for (const region of regions) {
      await firestore.collection("regions").doc(region.id).set(
        { name: region.name, created_at: timestamp },
        { merge: true },
      );
    }

    const assemblies = [
      { id: "assembly-jerusalem", name: "Assemblée Jérusalem" },
      { id: "assembly-macedoine", name: "Assemblée La Macédoine" },
      { id: "assembly-victoire", name: "Assemblée La Victoire" },
      { id: "assembly-jesus-sauve", name: "Assemblée Jésus Sauve" },
    ];
    for (const assembly of assemblies) {
      await firestore.collection("assemblies").doc(assembly.id).set({
        name: assembly.name,
        region_id: "region-sud",
        created_at: timestamp,
      }, { merge: true });
      console.log(`Assemblée prête : ${assembly.name} (${assembly.id}).`);
    }

    let admin = null;
    if (process.env.FIREBASE_ADMIN_UID) {
      admin = await auth.getUser(process.env.FIREBASE_ADMIN_UID);
      if (process.env.EPM_ADMIN_EMAIL && admin.email?.toLowerCase() !== process.env.EPM_ADMIN_EMAIL.toLowerCase()) {
        throw new Error("FIREBASE_ADMIN_UID ne correspond pas à EPM_ADMIN_EMAIL.");
      }
    } else if (process.env.EPM_ADMIN_EMAIL) {
      admin = await findOrCreateAuthUser(
        auth,
        process.env.EPM_ADMIN_EMAIL.toLowerCase(),
        process.env.EPM_INITIAL_ADMIN_PASSWORD,
        process.env.EPM_ADMIN_NAME || "Administrateur EPM",
      );
    }

    if (admin) {
      await firestore.collection("users").doc(admin.uid).set({
        full_name: process.env.EPM_ADMIN_NAME || admin.displayName || admin.email || "Administrateur EPM",
        email: admin.email || null,
        role: "admin",
        assembly_id: "assembly-jerusalem",
        created_at: timestamp,
      }, { merge: true });
      console.log(`Compte et profil administrateur prêts : ${admin.email} (${admin.uid}).`);
    } else {
      console.log("Aucun administrateur configuré. Définissez EPM_ADMIN_EMAIL et EPM_ADMIN_NAME, ou FIREBASE_ADMIN_UID.");
    }

    if (process.env.EPM_TREASURER_EMAIL) {
      const treasurer = await findOrCreateAuthUser(
        auth,
        process.env.EPM_TREASURER_EMAIL.toLowerCase(),
        process.env.EPM_INITIAL_TREASURER_PASSWORD,
        process.env.EPM_TREASURER_NAME || "Trésorier EPM",
      );
      await firestore.collection("users").doc(treasurer.uid).set({
        full_name: process.env.EPM_TREASURER_NAME || treasurer.displayName || treasurer.email || "Trésorier EPM",
        email: treasurer.email || null,
        role: "treasurer",
        assembly_id: "assembly-jerusalem",
        created_at: timestamp,
      }, { merge: true });
      console.log(`Compte et profil trésorerie prêts : ${treasurer.email} (${treasurer.uid}).`);
    } else {
      console.log("Compte trésorerie ignoré. Définissez EPM_TREASURER_EMAIL pour le créer.");
    }

    const userProfiles = await firestore.collection("users").get();
    for (const profile of userProfiles.docs) {
      const credentials = await ensureLoginCredentials(firestore, profile.id);
      console.log(`Connexion ${profile.get("full_name") || profile.id} — identifiant : ${credentials.identifier} · nom d’utilisateur : ${credentials.username} · mot de passe inchangé.`);
    }
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "auth/configuration-not-found") {
      console.error("Firebase Authentication n’est pas activé/configuré. Dans Firebase Console, démarrez Authentication et activez le fournisseur E-mail/Mot de passe, puis relancez firebase:setup.");
    } else {
      console.error("Échec de l’initialisation Firestore:", error);
    }
    process.exitCode = 1;
  }
}
