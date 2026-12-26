# EPM Life — première version

Application de gestion des assemblées de l’EPM, conçue à partir du prototype et du cahier des charges fonctionnel v1.1.

## Stack et architecture

- **Interface** : Next.js (React), TypeScript, Tailwind CSS et Plus Jakarta Sans.
- **API métier** : routes Node.js de Next.js, avec contrôle d’accès par profil et assemblée.
- **Identité et pièces jointes** : Firebase Authentication et Firebase Storage.
- **Données métier** : Cloud Firestore, lu et écrit côté serveur avec Firebase Admin.
- **Rapports** : service Python/FastAPI facultatif, qui ne reçoit que des agrégats.

Firestore remplace PostgreSQL comme source des données métier. Les collections utilisées sont `users`, `regions`, `assemblies`, `registration_requests`, `email_claims`, `worship_services` (et sous-collection `attendance_counts`), `treasury_entries`, `expenses`, `monthly_closures` et `audit_log`. Le navigateur ne lit ni n’écrit directement dans Firestore ; les règles incluses bloquent l’accès client et les API Node vérifient les jetons Firebase et les rôles.

## Fonctionnalités

- Tableau de bord, prochaines célébrations et effectifs.
- Barre supérieure : profil et paramètres du compte, déconnexion, thème clair/sombre, recherche avec accès direct aux modules et notifications d’actions à traiter (validations, paiements et clôtures).
- Trésorerie : registre mensuel des quêtes dominicales, des enveloppes de contributions, des offrandes d’évangélisation et des dîmes, registres séparés des quêtes du mercredi et du vendredi, dépenses avec justificatif, soldes de caisse, seuil de double validation à 50 000 FCFA et clôture mensuelle.
- Cultes : fiches détaillées des cultes parents/jeunes et réunions du soir, avec horaires, responsables, déroulé, références bibliques, annonces, sujets de prière et offrandes. Les effectifs distinguent hommes, femmes, jeunes, enfants, dirigeants, visiteurs et décisionnaires ; le total ne compte que les participants, sans double comptage des dirigeants ou décisionnaires.
- Programmation : calendrier mensuel des activités de l’année, avec catégories colorées, navigation par mois, ajout d’événements et sauvegarde par assemblée.
- Inscription avec validation administrative avant création du compte.
- Données de référence (administrateur) : consultation et filtrage des comptes et demandes en attente, création de demandes de compte, ainsi que consultation, création et modification des assemblées par pays (avec drapeau), région et statut. Les fiches d’assemblée affichent aussi leur référent et les comptes associés.
- Statistiques mensuelles : évolution des présences par catégorie, des cultes et activités, des dîmes et offrandes par rubrique et des dépenses par statut, avec sélection d’année/mois et consultation des lignes détaillées. Les rôles locaux restent limités à leur assemblée ; l’administrateur et le pasteur régional choisissent l’assemblée à consulter, le pasteur régional étant limité à sa région.
- Interface responsive et mode démo.

Le parcours d’accueil des visiteurs, l’import Excel, le pointage nominatif et son arbitrage complet, les budgets et l’export Excel restent à développer. Le bouton de pointage à arbitrer est informatif dans ce premier lot.

### Accès par rôle

- **Administrateur** : consulte toutes les assemblées et conserve la gestion des inscriptions, utilisateurs et assemblées.
- **Pasteur régional** : consulte en lecture seule toutes les assemblées de sa région. L’API vérifie la région associée à son profil pour chaque consultation.
- **Pasteur local** : consulte et gère les données de son assemblée, y compris les saisies de trésorerie; les paiements restent attribués au trésorier et les validations suivent le workflow.
- **Trésorier local** : consulte toutes les données de son assemblée, saisit les dîmes et offrandes et les dépenses, puis traite les opérations de trésorerie attribuées à son rôle. Il ne peut pas modifier la programmation, les cultes ou les présences.
- **Commissaire aux comptes** : accède uniquement à la trésorerie de son assemblée et aux validations de dépenses qui lui sont attribuées.
- **Responsable de mouvement** : consulte en lecture seule les informations de son assemblée.
- Les anciens profils **Secrétaire** restent compatibles, mais ce rôle n’est plus proposé pour les nouvelles demandes.

## Démarrer en mode démo

Prérequis : Node.js 20.9 ou plus récent et npm.

```powershell
cd "C:\Users\HP\OneDrive\Desktop\EPM LIFE\epm-life-app"
npm.cmd run dev
```

Ouvrir http://localhost:3000 et choisir **Explorer la démo**. Les données sont fictives et les saisies ne sont pas conservées. La démo locale n’a pas besoin de Firebase ni d’Internet après installation des dépendances.

## Configurer Firebase et les comptes réels

1. Dans Firebase Console pour le projet `epm-life`, activez **Authentication / E-mail et mot de passe**, créez la base **Cloud Firestore** et le bucket **Storage**.
2. Copiez `.env.example` vers `.env.local`. Les clés publiques déjà renseignées sont celles de la configuration Web fournie. Obtenez une clé de compte de service dans **Project settings / Service accounts** et placez son JSON compact dans `FIREBASE_SERVICE_ACCOUNT_JSON`. Cette clé est privée : ne la mettez jamais dans le navigateur, dans Git ou dans un message.
3. Renseignez `EPM_ADMIN_NAME`, `EPM_ADMIN_EMAIL`, `EPM_TREASURER_NAME` et `EPM_TREASURER_EMAIL` dans `.env.local`. Choisissez deux mots de passe temporaires différents d’au moins 12 caractères et mettez-les dans `EPM_INITIAL_ADMIN_PASSWORD` et `EPM_INITIAL_TREASURER_PASSWORD`. Gardez ces valeurs uniquement dans ce fichier local ignoré par Git. Vous pouvez laisser les deux champs de mot de passe vides si ces comptes existent déjà dans Firebase Authentication. Le script ne change pas le mot de passe d’un compte existant.
4. Initialisez les collections, comptes Authentication et profils de l’administrateur et de la trésorerie :

   ```powershell
   npm.cmd run firebase:setup
   ```

   Ce script ajoute les exemples `Région Sud`, `Région Nord`, `Assemblée Jérusalem`, `Assemblée La Macédoine`, `Assemblée La Victoire` et `Assemblée Jésus Sauve`. Les trois nouvelles assemblées sont rattachées à `Région Sud`. Il crée les comptes Authentication s’ils n’existent pas, puis associe les rôles initiaux `admin` et `treasurer` à `assembly-jerusalem`. Il attribue aussi un identifiant et un nom d’utilisateur aux profils existants qui n’en ont pas encore; il ne change pas leur mot de passe et affiche les nouveaux éléments de connexion dans le terminal. Exécutez de nouveau cette commande pour créer les assemblées dans Firestore. Vérifiez/remplacez les lieux d’exemple par les vrais lieux de l’EPM avant d’ouvrir les inscriptions. Si un compte administrateur existe déjà, vous pouvez fournir son UID avec `FIREBASE_ADMIN_UID`.
5. Déployez les règles Firestore et Storage incluses, depuis la racine du projet, avec Firebase CLI :

   ```powershell
   npx.cmd firebase-tools deploy --only firestore:rules,storage --project epm-life
   ```

   Les règles Firestore refusent les accès directs depuis le navigateur ; l’API serveur utilise le compte de service. Les règles Storage limitent les justificatifs aux fichiers autorisés et à leur propriétaire. Les liens de téléchargement Firebase restent des liens porteurs : ne les partagez pas en dehors de l’application.
6. Dans `.env.local`, réglez `NEXT_PUBLIC_ENABLE_DEMO=false` et redémarrez Next.js.

Les demandes créées via **S’inscrire** sont visibles dans **Demandes d’inscription** pour un administrateur. À l’approbation, un compte Authentication et le profil Firestore sont créés ; l’identifiant, le nom d’utilisateur et le mot de passe initial sont affichés une seule fois à l’administrateur. Il doit transmettre ces trois valeurs par un canal sécurisé. La connexion se fait avec ces valeurs, et non avec l’adresse e-mail; celle-ci reste conservée comme renseignement de contact. Dans **Profil**, l’utilisateur peut ensuite modifier son nom d’utilisateur et son mot de passe (12 caractères minimum, avec confirmation du mot de passe actuel); l’identifiant reste fixe. Les rôles administrateur et pasteur régional ne sont pas attribués librement par un utilisateur existant : l’administrateur doit valider les demandes de rôle.

Les valeurs de configuration Web Firebase ne sont pas des clés de compte de service ; elles peuvent être intégrées au client. Restreignez néanmoins la clé API aux API et sites autorisés depuis Google Cloud.

### Données PostgreSQL existantes

L’application n’utilise plus PostgreSQL. Aucune base PostgreSQL n’était configurée lors du changement vers Firestore ; aucune migration automatique de données n’est donc effectuée. Si une ancienne base contient des données utiles, exportez-les et migrez-les avant de l’abandonner. Le fichier `db/schema.sql` est conservé comme référence de l’ancien schéma, pas utilisé par les API actuelles.

## Rapports Python facultatifs

Pour activer le résumé Python, renseignez `REPORTING_SERVICE_TOKEN` et démarrez le service :

```powershell
docker compose --env-file .env.local up -d reporting
```

Sans Docker, installez `services/reporting/requirements.txt`, définissez `REPORTING_SERVICE_TOKEN`, puis lancez `uvicorn main:app --app-dir services/reporting --host 127.0.0.1 --port 8000`.

## Vérifications

```powershell
npm.cmd run lint
npx.cmd tsc --noEmit
npm.cmd run build
python -m py_compile services\reporting\main.py
```

## Points restant à arbitrer par l’EPM

La date limite de clôture, les retenues, les destinations des rubriques « Spécial » et « Contributions à l’Évangéliste », le deuxième valideur des dépenses et les règles de réception des transferts doivent être confirmés. Les règles encore ouvertes sont exposées comme points de configuration ou signalées dans l’interface et ne doivent pas être considérées comme une décision de l’EPM.
