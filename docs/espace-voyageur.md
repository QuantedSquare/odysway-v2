# Espace Voyageur — définition et passation

État au 16/10/2026. Maquette de référence : « Odysway - Espace Voyageur (maquette).html »
(fournie par Odysway, hors dépôt). Branche du socle : `claude/odysway-client-space-integration-813b7d`.

## 1. La fonctionnalité complète

Un espace personnel sur `odysway.com/mon-espace` où chaque client retrouve, sans
avoir créé de compte, tout ce qui concerne ses voyages :

| Bloc de la maquette | Contenu cible | État |
|---|---|---|
| Connexion | Code à 6 chiffres par email, Google, **puis mot de passe facultatif** | fait (§4.2) |
| Tableau de bord | Salutation, alertes (solde, option, document manquant), prochain départ, check-list « Avant le départ », documents récents | fait, sauf documents et passeport dans la check-list |
| Mes voyages | À venir / en cours / passés, fiche par dossier | fait |
| Paiement | Prix, déjà réglé, reste, échéance, historique, « Payer le solde » | fait (historique = paiements en ligne Stripe/Alma) |
| Voyageurs | Voyageurs du dossier, invitation par email, compagnons du départ (consentement) | fait |
| Mon profil | Identité, passeport (+ scan), régime alimentaire, allergies, contact d'urgence, champ libre | fait (§4.3), lu dans Ulysse (fiche départ) |
| Mes documents | Fiche voyage, carnet de séjour, billets, assurance, CGV, factures | fait (§4.4), déposés depuis Ulysse |
| Relances | Les rappels de solde (J-90, J-75, J-65) renvoient vers l'espace, jamais vers un lien de paiement | à faire (§4.5) |
| Avis | Étoiles et avis sur les voyages passés | hors périmètre pour l'instant |

### Décisions prises (ne pas rediscuter sans Odysway)

- **Même instance Supabase qu'Ulysse** (BackOffice-PROD, `ufyskkwszklmrgcifanb`).
  Ulysse refuse déjà tout compte absent de `ulysse.members` : aucun rôle « staff » à ajouter.
- **Code à 6 chiffres plutôt que lien magique** (les liens sont consommés par les
  antivirus de messagerie, et ne marchent pas d'un appareil à l'autre).
- **Aucune migration de comptes.** Le compte naît à la première connexion ; l'email
  ne sert qu'à amorcer le lien vers les contacts AC (`client_account_links`, N-N) ;
  ensuite `ac_contact` fait foi (un email corrigé dans AC ne fait rien perdre).
- **Un email inconnu obtient quand même un compte** (état vide + « Retrouver un
  dossier ») : refuser révélerait quelles adresses sont clientes.
- **Co-voyageurs inclus** : les voyageurs du deal (champs AC « Voyageur 1..15 »,
  sans email → rattachement par invitation du titulaire) et les autres voyageurs
  du même départ de groupe, en « Prénom I. », **seulement s'ils y ont consenti**
  (`visible_groupe`, faux par défaut). Les autres sont seulement comptés.
- **Fichiers dans des buckets Supabase privés**, servis par le serveur uniquement.
- **Échéance du solde : J-60** (« soit 60 jours avant le départ » dans la maquette).
  Hypothèse, aucune règle n'existait : `ECHEANCE_SOLDE_JOURS` dans `server/utils/espaceVoyageur.js`.

## 2. Architecture du socle (livré)

```
Navigateur (/mon-espace, rendu client seul, no-store, noindex)
  └─ useEspace.js : supabase-js (clé publiable), session dans localStorage « odysway-espace »
       └─ $fetch /api/v1/espace/**  avec  Authorization: Bearer <access_token>
Nitro
  ├─ espaceAuth.js      jeton revérifié par supabase.auth.getUser (service_role)
  ├─ espaceDossiers.js  rattachement par email, dossiers du compte, voyageurs, compagnons
  ├─ espaceVoyageur.js  règles PURES (testées) : parsing voyageurs, paiement, visibilité
  ├─ espaceCodes.js     codes de rattachement (HMAC, 15 min, 5 essais) — PUR
  ├─ espaceEmails.js    HTML des emails Brevo (échappé) — PUR
  └─ paiementsLecture.js  Stripe + Alma, partagé avec le Docteur d'Ulysse
Supabase (BackOffice-PROD) — RLS sans policy, droits retirés à anon/authenticated
  ├─ client_account_links   compte ↔ contact AC
  ├─ deal_travelers         voyageurs d'un deal + invitation + consentement
  └─ client_link_codes      codes de rattachement hachés
```

Règles d'accès (toutes côté serveur, à partir du compte, jamais d'un id fourni seul) :

- **titulaire** = le contact AC du deal est rattaché au compte → tout voir, payer, inviter ;
- **voyageur** = une ligne `deal_travelers` du deal porte le compte → voyage + groupe, **aucun montant** ;
- tout autre dossier → **404** (jamais 403).

Deals visibles : pipeline 2 hors Perdu/Supprimé/supprimés ; pipeline 1 seulement
avec une réservation active ; jamais 3 ni 4.

Voyageurs : relus depuis AC par le webhook `dealUpdate` (sans appel AC de plus,
jamais bloquant) et par l'espace si la dernière lecture a plus de 6 h.

Endpoints : `GET moi`, `GET dossiers/:dealId`,
`POST dossiers/:dealId/voyageurs/:slot/invitation` (`{ email }` ou `{ email: null }`),
`POST dossiers/:dealId/voyageurs/:slot/visibilite` (`{ visible }`),
`POST rattachement/code`, `POST rattachement/verifier`.

Pages : `connexion`, `index` (tableau de bord), `voyages`, `voyages/[dealId]`, `rattacher`.
Layout `espace` (menu latéral, rangée défilante sur mobile). Tout en composants
Vuetify, **thème inchangé** (les couleurs de la maquette existent déjà dans le thème :
`sky`, `soft-blush`, `yellow-light-2`, `surface-panel`, `cream`). Les boutons de l'espace
sont en casse normale via un `v-defaults-provider` local.

Liés : correctif Ulysse `claude/members-email-exact` (dépôt `ulysse`, commit `2e8f392`) —
la recherche de membre par `ilike` laissait `_` et `%` jouer les jokers ; **à mettre en
production avant d'ouvrir l'espace**.

## 3. Avant d'ouvrir l'espace aux clients

1. **Ulysse** : pousser et déployer `claude/members-email-exact`.
2. **Supabase Auth (BackOffice-PROD)**, tableau de bord — relu le 23/10/2026
   (réglages non lisibles par l'API) :
   - [x] Templates « Magic link or OTP » et « Confirm sign up » en français, code
     `{{ .Token }}` seul (plus de lien). « Confirm email » est actif : un nouveau compte
     reçoit « Confirm sign up », d'où les deux modèles. Longueur du code : 6, expiration 600 s.
   - [x] SMTP personnalisé Brevo (`smtp-relay.brevo.com:587`, expéditeur contact@odysway.com
     « Odysway »). Avant : service intégré, **2 emails/heure pour tout le projet**.
     Rate Limits : 150 emails/h, 60 s entre deux emails au même compte. L'envoi réel
     reste à confirmer par la recette (identifiant SMTP non vérifiable).
   - [x] Mots de passe : longueur minimale 12, « Prevent use of leaked passwords » activé
     (l'advisor ne le signale plus), « Secure password change » activé, « Require current
     password » laissé **désactivé** (sinon un client connecté par code ne peut pas définir
     son mot de passe). « Password requirements » : minuscule, majuscule, chiffre et symbole
     (choix d'Odysway du 23/10) — règle affichée par la page Sécurité (`REGLE_FAMILLES`,
     mêmes jeux de caractères que Supabase : ni lettre accentuée ni espace ne comptent),
     refus `weak_password` / `characters` traduit. Changer ce réglage = changer la règle.
   - [x] Captcha désactivé (l'espace n'envoie pas de jeton captcha : ne pas l'activer seul).
   - URL Configuration → Redirect URLs : `https://odysway.com/mon-espace/connexion` et les
     previews vérifiées le 22/10 et le 23/10 par `auth.flow_state` ; ajouter
     `https://dev.odysway.com/mon-espace/connexion` (absente au 23/10/2026 : Google
     y renvoyait sur Ulysse),
     `https://odysway-v2-*-odysway.vercel.app/mon-espace/connexion` (previews, nom
     d'hôte haché) et `http://localhost:3000/mon-espace/connexion`. **Indispensable
     pour Google** : le Site URL est celui d'Ulysse, et toute URL de retour refusée
     renvoie silencieusement le client sur Ulysse avec son code. L'URL de retour ne
     porte aucun paramètre (la destination attend en `sessionStorage`), car une
     entrée exacte refuse la même URL suivie d'un `?…`.
     **Même liste dans `ORIGINES_RETOUR` (`app/utils/espaceConfig.js`)** : sur une
     origine absente du code, le bouton Google n'est pas proposé (le code par email
     reste). Ajouter une origine au code seulement APRÈS l'avoir ajoutée à Supabase.
     Pour tester une entrée sans se connecter : `GET /auth/v1/authorize?provider=google&redirect_to=…&code_challenge=…&code_challenge_method=s256`,
     puis lire `auth.flow_state.referrer` (id = `state`) : le Site URL d'Ulysse = refusée.
   - Site URL : le passer à `https://odysway.com/mon-espace/connexion` (Ulysse envoie
     toujours son propre `redirectTo`, il n'en dépend pas). Une URL oubliée mène
     alors le client sur l'espace, avec un message d'échec, jamais sur Ulysse.
   - Déconnexions : l'espace ferme sa seule session (`signOut({ scope: 'local' })`).
     La portée par défaut, `global`, révoque toutes les sessions du compte : un
     membre de l'équipe qui testait l'espace avec son compte Google perdait Ulysse,
     et inversement (Ulysse appelle encore `signOut()` global à la déconnexion et
     au refus d'un non-membre).
   - Google : déjà actif pour Ulysse. L'écran de consentement affiche le domaine
     `ufyskkwszklmrgcifanb.supabase.co` ; un domaine personnalisé Supabase
     (`auth.odysway.com`, option payante) le remplacerait par Odysway.
3. **Vercel** — [x] clé ajoutée en Preview et Production le 23/10/2026 (preprod vérifiée :
   « Mon espace » ouvre la connexion, retour Google accepté).
   `NUXT_PUBLIC_ESPACE_SUPABASE_KEY` (clé publiable `sb_publishable_…`) en Preview **et** Production (et dans le `.env` local) — sans elle le client
   Supabase ne se crée pas : « Mon espace » mène à la page de connexion, qui affiche
   « Espace voyageur momentanément indisponible » (erreur `[espace]` dans la console
   du navigateur), et le build avertit `[espace] … configuration incomplète` si le
   lien est visible. Variable publique, donc nouveau build requis. (Avant le
   22/10/2026, `createClient` levait dans le middleware : le bouton paraissait mort.)
   `NUXT_PUBLIC_ESPACE_SUPABASE_URL` (facultatif, défaut BackOffice-PROD), puis
   `NUXT_PUBLIC_ESPACE_LIEN_VISIBLE=true` en Production le jour de l'ouverture (seul interrupteur).
4. **Recette de bout en bout sur la preview** (jamais faite : aucun compte de test n'a
   été créé en production) : code, Google, client à plusieurs dossiers, email inconnu,
   rattachement d'une 2e adresse, invitation puis connexion de l'invité, consentement
   groupe, paiement du solde jusqu'à Stripe.

## 4. Reste à faire

### 4.1 Points d'attention du socle

- Le titulaire est reconnu dans les voyageurs par **nom + prénom** du contact AC.
  S'ils diffèrent (nom d'usage, faute), il choisit **« C'est moi »** sur sa place —
  FAIT (branche `claude/espace-corriger-voyageurs`) :
  - `POST dossiers/:dealId/titulaire` `{ slot }` (ou `{ slot: null }` : retour à la
    reconnaissance par le nom, lien « Ce n'est pas vous ? ») ; titulaire seulement ;
    refusé sur la place d'un autre compte ou invitée à une autre adresse.
  - Gardé dans `deal_travelers.holder_manuel` (migration
    `20261022185505_espace_titulaire_choisi`, appliquée en prod le 22/10/2026 ;
    index unique partiel : une place choisie par deal). La synchro AC
    (`synchroniserVoyageurs`) tient la place choisie pour celle du titulaire tant
    qu'elle existe dans AC, sinon revient au nom.
  - Corriger sa propre place pose ce choix d'office : changer son nom ne fait pas
    perdre la ligne « (vous) ».
- **Règlements hors ligne dans l'historique — FAIT** (branche `claude/confident-driscoll-28437d`).
  `paiementsLecture.lireEncaissements` lit `ulysse.encaissements` (service_role,
  montants en **euros** `numeric(10,2)`, pas en centimes) ; la règle pure
  `espaceVoyageur.historiquePaiements` fusionne Stripe, Alma et le journal, testée.
  Une ligne du journal n'est listée que si elle est déjà dans « Déjà réglé » :
  saisie reportée dans AC (`ac_le` rempli), ou reprise **confirmée** avec un moyen
  connu (date = `recu_le`, « — » si absente). Ni archivée, ni saisie en échec de
  report, ni reprise « à confirmer » (écart Total payé − Stripe − Alma, moyen et
  date inconnus : ce n'est pas un paiement vérifié). Pas de doublon possible : le
  journal ne contient que l'argent passé hors de Stripe et d'Alma, et une reprise
  est par définition ce qu'ils n'expliquent pas. Cohérence : `horsListe` = « Déjà
  réglé » − Σ(reçu − remboursé) des lignes payées, la même égalité que l'ARG-04 du
  Docteur ; s'il est positif, la fiche affiche « « Déjà réglé » comprend aussi X €
  réglés hors ligne, pas encore détaillés ici » (cas des 75 reprises à confirmer
  en production au 22/10/2026, 164 k€ ; aucune saisie encore). Négatif (webhook AC
  en retard) ou source illisible : rien n'est annoncé. Le Docteur d'Ulysse n'est
  pas touché (`lirePaiements` inchangé). Démo : Népal = carte + chèque vacances
  (+ une saisie non reportée, cachée), Maroc = Alma + reprise à confirmer.
- **Référence de dossier lisible — rien à afficher, format à valider avec Alex.**
  Aucune référence de **dossier** n'existe dans les données : `travel_dates.bms_reference`
  est le code catalogue du **voyage** (`AS-NEP-1`, partagé par toutes les dates et
  tous les voyageurs, rempli sur 225 dates sur 1 267, parfois un libellé libre
  « Ecosse ») ; Sanity `bmsReference` est le même code ; Ulysse n'a pas de
  numéro de dossier (seule `ulysse.chapka_dossiers.reference`, propre à
  l'assurance). On garde donc « Dossier n° {deal} ». Pistes à trancher : afficher
  le code voyage à côté du n° (« AS-NEP-1 · 17037 », sans rien inventer), ou créer
  une vraie séquence « ODY-26-0473 » (colonne + numérotation à décider).
- **Cache « voyageurs relus » — constaté, aucune action.** `voyageursAJour`
  (`espaceDossiers.js`) garde l'heure de la dernière relecture AC sous
  `espace:voyageurs:{dealId}` dans `useStorage('cache')`, sans montage configuré
  (`nuxt.config.ts`) : mémoire de l'instance Nitro en production. Chaque instance
  Vercel froide relit donc une fois les dossiers du titulaire qui ouvre une fiche
  (en série, ≤ 1 appel AC par dossier), et la marque posée par le webhook
  `dealUpdate` ne sert qu'à son instance. Coût : quelques lectures AC, données
  toujours justes (AC fait foi). Si un jour il fallait le partager, la colonne
  `deal_travelers.synced_at` existe déjà — sauf pour un deal sans aucun voyageur,
  qui n'a pas de ligne.

### 4.2 Connexion par mot de passe — FAIT (branche `claude/espace-mot-de-passe`)

Après une première connexion par code ou Google, le client définit un mot de passe
dans « Connexion et sécurité » (`/mon-espace/securite`) et choisit « Mot de passe »
sur la page de connexion. Le code reste toujours disponible et sert de « mot de
passe oublié » : on se connecte par code, puis on redéfinit son mot de passe.

- **Appel direct à Supabase Auth** (`updateUser({ password })`), pas d'endpoint Nitro :
  le navigateur détient le jeton et peut de toute façon appeler Supabase lui-même,
  une garde serveur serait contournable. Les vrais contrôles sont donc :
  - les réglages de Supabase Auth (longueur minimale, mots de passe ayant fuité,
    « Secure password change ») — à régler, voir §3 ;
  - **Ulysse n'accepte que les sessions Google** (`amr` du jeton, branche Ulysse
    `claude/members-email-exact`) : un membre qui poserait un mot de passe depuis
    son espace client n'ouvre pas Ulysse avec.
- **Connexion récente exigée** : si la dernière authentification (`amr` du jeton,
  qui survit aux rafraîchissements) date de plus de 10 minutes, l'espace redemande
  un code avant d'afficher le formulaire. Confort et garde-fou face à un ordinateur
  resté ouvert, pas une frontière de sécurité (voir ci-dessus).
- Règles affichées et vérifiées avant envoi (`app/utils/espaceMotDePasse.js`, testé) :
  12 caractères, 72 octets au plus (limite bcrypt), 5 caractères différents, pas
  l'identifiant de l'email, pas d'espace en bordure. Erreurs Supabase traduites
  (`weak_password` / `pwned`, `invalid_credentials`, limites de débit…).
- `user_metadata.mot_de_passe = true`, posé dans le même appel, ne sert qu'à
  l'affichage (« Définir » ou « Modifier ») : Supabase n'expose pas l'existence d'un
  mot de passe.
- Échec de connexion : un message unique, que l'email existe ou non.
- Tableau de bord : suggestion « Connectez-vous plus vite », masquable, tant
  qu'aucun mot de passe n'est défini.

**Réglages Supabase Auth à faire en plus de §3** : Password → longueur minimale 12,
« Leaked password protection » activée (l'advisor la signale désactivée), « Secure
password change » activé ; Rate Limits → garder la limite sur `/token`.

**Mode démo local** : `NUXT_PUBLIC_ESPACE_DEMO=true` dans `.env` puis `npm run dev`.
Données de la maquette, aucun appel à Supabase ni à l'API ; code `123456`.
Uniquement sous `import.meta.dev` : le module `app/dev/espaceDemo.js` n'entre dans
aucun build. « Continuer avec Google » y ouvre une session vieille de 2 h, pour voir
la reconfirmation par code.

### 4.3 Mon profil voyageur — FAIT (branche `claude/espace-profil-voyageur`)

Une fiche par **place** de dossier (`traveler_profiles.deal_traveler_id`), page
`/mon-espace/voyages/:dealId/voyageurs/:slot` ; « Mon profil » (`/mon-espace/profil`)
liste toutes les places que le compte peut remplir sur ses voyages à venir.

- **Qui** : la personne si elle a un compte ; sinon le titulaire pour elle (enfant,
  proche non invité, et sa propre place). Un adulte invité garde ses données pour lui :
  le titulaire ne voit que « complet / à compléter ». Tout autre cas → 404.
- **Pièce d'identité** : passeport ou carte d'identité, numéro, expiration, pays.
  - Numéro **chiffré par l'application** (AES-256-GCM, `server/utils/espaceChiffrement.js`,
    clé `ESPACE_CHIFFREMENT_KEY`) ; seuls les 4 derniers caractères restent en clair.
    **Le navigateur ne reçoit jamais le numéro** ; le modifier = le ressaisir.
  - Avertissement si la pièce expire moins de 6 mois après le retour.
  - Copie (page photo) : bucket privé `traveler-files`, type vérifié sur les octets
    (PDF, JPEG, PNG, HEIC), 10 Mo, nom tiré au hasard ; lecture par lien de 60 s ;
    dépôt / lecture / suppression / purge journalisés (`traveler_file_access`).
  - **Purge** des copies 30 jours après le retour : `POST /api/v1/webhooks/espace/purge-pieces`
    avec `x-cron-secret` (même secret que le cronjob des options). **À planifier**
    (une fois par jour, là où le cronjob des options l'est déjà).
- **Régime** (puces de la maquette, « Je mange de tout » exclusif), allergies,
  **contact d'urgence** (nom, lien, téléphone), champ libre.
- **Téléphone** du voyageur lui-même (`traveler_profiles.telephone`), facultatif, dans
  le bloc pièce d'identité.
- **Questions propres au voyage** (lot L3, branche `claude/espace-profil-questions`) :
  saisies voyage par voyage dans le Studio, onglet « Espace Voyageur » du voyage,
  champ `questionsVoyageurs` — { `libelle`, `cle` stable (`^[a-z][a-z0-9_]{1,39}$`,
  unique), `aide`, `type` `choix|texte|nombre`, `options` (choix, ≥ 2), `unite` /
  `min` / `max` (nombre), `obligatoire`, `reutilisable` }, 20 au plus. Ex. Népal : pointure +
  prêt de crampons, taille de veste XS–XL, poids pour le portage, puja ou lodge.
  - Lues par `espaceProfils.questionsDuVoyage(slug)` (slug de la date, sinon du deal ;
    API Sanity sans CDN, cache 60 s par instance), nettoyées par
    `espaceProfil.normaliserQuestions` (une question invalide est écartée).
  - Réponses dans `traveler_profiles.reponses` (jsonb clé → valeur), validées par
    `espaceProfil.fusionnerReponses` : choix parmi les options, nombre (virgule
    acceptée) dans [min, max], texte ≤ 500. Une valeur vide efface la réponse ; une
    clé inconnue est ignorée ; les réponses à une question **retirée** du voyage
    sont gardées. Réponse invalide → 400 `{ erreurs: { cle: message } }`.
  - **Changer la clé** d'une question perd ses réponses ; **renommer un choix** rend
    les réponses qui le citaient « hors choix » (comptées comme manquantes, montrées
    telles quelles à l'équipe avec `horsChoix: true`).
  - Sanity muet : la page le dit, la complétude fait comme s'il n'y avait pas de
    question, et enregistrer des réponses répond 503 (le reste du profil passe).
  - **Reprise d'un voyage à l'autre** (« Reprendre mes informations ») : seulement
    les questions actuelles cochées **`reutilisable`** dans le Studio (« Réponse
    personnelle » : pointure, taille de veste…), **par clé identique** — d'où la
    consigne de garder la même clé d'un voyage à l'autre. `espaceProfil.reponsesAReprendre`
    ne reprend que les réponses qui valent encore contre la question ACTUELLE (choix
    toujours proposé, nombre dans les bornes) et n'écrase jamais une réponse déjà
    donnée sur le nouveau profil ; le reste est ignoré sans erreur. Sanity muet : le
    reste du profil est repris, sans les réponses.
- **Complétude** (`espaceProfil.completude`) : `manques` ⊂ `piece`, `regime`,
  `urgence`, `questions` (questions **obligatoires** sans réponse valable, détail dans
  `questionsManquantes`), et `pourcentage` pour la jauge : pièce, régime, contact
  d'urgence = un bloc chacun, les questions obligatoires = un 4e bloc au prorata,
  arrondi vers le bas ; 100 si et seulement si `complet`. Les listes (fiche dossier,
  `GET /espace/profils`) transmettent `resumeCompletude` { complet, manques,
  pourcentage, expireTropTot }. La fiche de la place affiche le pourcentage et
  « Dernière modification le … ». Le téléphone et les questions facultatives ne
  comptent pas.
- **Équipe** (`vueEquipe`, `GET /ulysse/dates/:dateId/profils`) : `telephone`, et
  `reponses` = une ligne par question actuelle du voyage { cle, libelle, type, unite,
  obligatoire, valeur (null si sans réponse), horsChoix } ; `date.questions` donne la
  liste des questions (colonnes d'un export), `date.questionsLues` faux si Sanity
  n'a pas répondu.
- **Reprise** : si la personne a rempli un profil pour un voyage précédent, l'espace
  propose de le reprendre (tout sauf la copie de la pièce ; des réponses aux
  questions, seulement les `reutilisable`, voir ci-dessus).
- **AC** : « Passeport reçu » (110) et « Régime alimentaire reçu » (111) passent à
  `||Oui||` quand **tous** les voyageurs du dossier sont renseignés. Jamais décochés.
- Tableau de bord : ligne « Profils voyageurs » dans la check-list, alerte si une
  pièce expire trop tôt ; fiche dossier : statut et bouton par voyageur.

**Avant la mise en ligne**
- `ESPACE_CHIFFREMENT_KEY` (32 octets en base64, `openssl rand -base64 32`) sur
  Vercel, **la même clé pour dev, preview et production** : la base est partagée,
  un numéro chiffré depuis la recette doit rester lisible en prod. Garder une copie
  de la clé dans le coffre de mots de passe : la perdre rend tous les numéros illisibles.
- Planifier la purge (ci-dessus).

**Reste à faire sur le profil**
- ~~Lecture côté Ulysse~~ — FAIT (odysway-v2 #305, Ulysse #90) : onglet « Voyageurs »
  de la fiche départ, droit **restreint** `profils-voyageurs` (Alex seul par migration,
  les autres depuis Admin › Droits). `GET /api/v1/ulysse/dates/:dateId/profils` déchiffre
  les numéros ; chaque profil lu et chaque copie ouverte sont journalisés des deux côtés.
  Numéros masqués par défaut, « Copier pour les billets » (TSV pour tableur).
- ~~Modifier nom / date de naissance d'un voyageur~~ — FAIT (branche
  `claude/espace-corriger-voyageurs`) : bouton « Corriger » par voyageur (titulaire
  seulement), `POST dossiers/:dealId/voyageurs/:slot/identite`
  `{ avant, apres: { prenom, nom, dateNaissance } }`. Règles pures dans
  `server/utils/espaceCorrection.js`, parcours dans `espaceCorrections.js`.
  - Champ AC réécrit au format du tunnel `Prénom_Nom_JJ/MM/AAAA_ISO`, ce qui suit la
    date recopié tel quel (ISO) ; puis note AC « Correction depuis l'Espace Voyageur
    par <email> : Voyageur N « avant » → « après » », `deal_travelers` resynchronisé,
    alerte Slack.
  - Garde-fous validés par Alex (22/10/2026) :
    - **verrou** si « Billets achetés » (AC 43, relu dans AC au moment d'écrire) ou à
      **moins de 30 jours** du départ (`DELAI_CORRECTION_JOURS`), voyage commencé
      compris : la modale affiche « contactez-nous » et un lien vers `/contact` ;
    - **409** si AC ne porte plus ce que la page affichait (la place est relue) ;
    - prénom ≤ 50, nom ≤ 80 caractères, lettres / espaces / tirets / apostrophes,
      **jamais `_`** (séparateur que Chapka découpe) ; date réelle, passée, ≤ 120 ans ;
    - **date de naissance d'un mineur** au départ (avant ou après) : refusée, le tarif
      enfant peut en dépendre — l'équipe la corrige. Son nom reste corrigeable.
  - Tout reste modifiable, y compris remplacer la personne : Slack le signale
    (« probablement une autre personne ») quand prénom ET nom changent, et rappelle
    de prévenir Chapka si une assurance est souscrite sur un deal déjà payé
    (pipeline 2) — Chapka ne lit les voyageurs qu'au premier paiement.
  - Slack : `SLACK_URL_ESPACE`, sinon `SLACK_URL_PAIEMENTS`. **À créer sur Vercel**
    si l'équipe veut un canal dédié.
  - Démo : Camille est inscrite sous « Rousseau-Martin » (pas de « (vous) », bouton
    « C'est moi ») ; le Maroc, passé, montre le verrou.

### 4.4 Documents — FAIT (branche `claude/espace-documents`, Ulysse `claude/documents-voyage`)

- **Dépôt par l'équipe dans Ulysse** (fiche départ, onglet « Voyageurs ») : type
  (fiche voyage, carnet, billets, assurance, facture, autre), titre, portée **tout le
  départ** ou **un dossier**, « réservé au titulaire » (coché d'office pour une facture),
  « disponible le » (affiché « Bientôt » avant). Le fichier part directement dans le
  bucket privé `trip-documents` par URL signée ; le document reste **brouillon** jusqu'à
  sa publication, qui vérifie que le fichier est bien arrivé.
- **Côté client** : page « Mes documents », bloc de la fiche dossier, carte « Mes
  documents de voyage » du tableau de bord (4 premiers). Badge « Nouveau » jusqu'à la
  première ouverture (`trip_document_views`), « Bientôt » + date pour les documents
  datés. Téléchargement par lien de 60 s, nom de fichier tiré du titre.
- Liens permanents gardés : programme sur odysway.com, CGV, carnet en ligne (`travel_book`).

**Annonce aux clients — FAIT (branche `claude/espace-notification-documents`, Ulysse `claude/documents-voyage`)**
- **Publier n'envoie rien** (décision d'Alex). Sur la fiche départ d'Ulysse, les documents
  publiés, disponibles et pas encore annoncés portent la mention « à annoncer ». Le bouton
  « 📧 Prévenir les clients… » ouvre un aperçu : documents concernés, destinataires et ce
  que chacun recevra, mode d'envoi. Après confirmation, **un seul email récapitulatif
  par client** (`nouveauxDocuments`), lien vers `/mon-espace/documents`, sans jeton.
- Destinataires : **titulaires des dossiers actifs** du départ (ou du seul dossier visé)
  et, sauf document réservé au titulaire, les **voyageurs invités** ; une adresse une fois.
- `GET /api/v1/ulysse/dates/:dateId/annonce` (aperçu, n'écrit rien) ;
  `POST …/annonce` `{ documentIds }` : n'envoie que les documents vus dans l'aperçu
  (un document publié entre-temps attend le clic suivant). Journal par couple
  (document, adresse) dans `trip_document_notifications` : rejouer l'appel n'envoie rien
  de plus, un échec Brevo est reproposé. `notifie_le` posé quand plus aucune adresse du
  document n'est en échec. Logique pure : `espaceNotification.regrouperAnnonce`.
- « Disponible le » futur : le document n'est proposé qu'à partir de cette date. Plus de
  tâche planifiée ni d'envoi automatique.
- **Garde-fou** : `ESPACE_NOTIFICATIONS`, jamais déduit de l'environnement (dev partage
  la base de prod, donc les vrais clients) :
  - absente → l'aperçu s'affiche, l'envoi répond 409, rien n'est écrit ;
  - `redirection:<email>` → tout part vers cette adresse, sujet préfixé
    `[Recette → client@…]` ; journalisé `redirige`, ce qui **ne compte pas** en
    production (le document reste à annoncer, `notifie_le` n'est pas posé) ;
  - `actif` → les clients sont prévenus. **À ne poser qu'en production.**
- Migration `20261023111833_espace_annonce_sans_notifier_clients.sql` : supprime
  `trip_documents.notifier_clients` (plus utilisée). **Appliquée en prod le 23/10/2026.**

**Reste à faire**
- Contrat d'assurance Chapka et factures clients : pas de génération automatique ;
  déposés à la main. Date d'acceptation des CGV : non stockée.
- Écarter un document de l'annonce pour de bon (correction d'un document déjà connu) :
  aujourd'hui il reste « à annoncer » tant qu'on ne l'envoie pas.

### 4.5 Activation et relances

**Échéance du solde : J-30, Pérou J-45** (décision du 22/10/2026, remplace
l'hypothèse J-60 du §1). C'est la règle que les relances AC écrivent aux clients
depuis 2024 et que l'annulation applique ; l'espace affichait « en retard » des
clients encore dans les temps. `ECHEANCE_SOLDE_JOURS` = 30 et
`ECHEANCE_SOLDE_JOURS_PEROU` = 45 dans `server/utils/espaceVoyageur.js` ; le Pérou
est reconnu par l'iso du deal (`PE` / `PER`), à défaut par le pays.

**Les relances de solde existent déjà, dans AC : on les garde.** Pas de cron, pas de
table d'idempotence, pas de job pg_cron côté odysway-v2 : les SMS, appels et la tâche
« Annuler voyage » d'AC sont enchaînés aux mêmes emails, un second circuit aurait
doublé les envois.

| Automatisation AC | Emails clients (campagne) | Lien actuel |
|---|---|---|
| 3 « Solde en retard » | J-40 sans assurance (14), J-40 assurance prise (26), J-31 « plus qu'un jour » (16) ; puis SMS J-35, appel J-32, annulation | `%DEAL_LIEN_DE_PAIEMENT%` |
| 75 « Solde Pérou J-45 » | J-55 assurance prise (75), J-55 sans assurance (77), J-46 (79) | `%DEAL_LIEN_DE_PAIEMENT%` |
| 5 « Confirmation Réservations » | « Réservation Confirmée Vdef » (18) | aucun |
| 21 « Pose d'Option » | Pose d'option (98), fin d'option (100) | — |

Inventaire du 22/10/2026 (90 derniers jours) : aucun email de réservation ni de
relance ne part du code. Côté Brevo, seul le modèle 250 (formulaire de contact,
prospects) est encore envoyé ; les modèles « Relance Solde J-40 / J-31 »,
« Réservation confirmée », « Solde payé » sont des restes d'avant AC. Côté code :
`espaceEmails.js` (code de rattachement ; invitation, qui pointe déjà vers
`/mon-espace/connexion`) et, avec la PR #308, l'annonce d'un nouveau document.

**À faire dans AC, le jour de l'ouverture de l'espace (§3), pas avant** :
- relances 14, 26, 16, 75, 77, 79 : le bouton « Régler mon solde » vise
  `https://odysway.com/mon-espace` au lieu de `%DEAL_LIEN_DE_PAIEMENT%`, avec une
  ligne sur la connexion par code (texte validé par Alex dans la PR) ;
- confirmation 18 : bloc « Votre Espace Voyageur » + bouton vers `https://odysway.com/mon-espace`.

Le lien ne porte ni jeton ni adresse : un email transféré n'ouvre rien. Le tableau de
bord de l'espace affiche l'alerte de solde, qui mène à `/mon-espace/voyages/:dealId#paiement`
(la connexion garde la destination, ancre comprise). Pour un lien direct vers le
dossier depuis AC, il faudrait un champ de deal « Lien espace voyageur » rempli par
le code (`https://odysway.com/mon-espace/voyages/<dealId>#paiement`) : à créer dans
AC puis à ajouter à `customFieldsMapDeal`, si le clic de plus gêne.

**Reste** : campagne d'ouverture (voyageurs à départ futur d'abord, ~250, puis les
autres), même lien sans jeton.

### 4.6 Compte — FAIT (branche `claude/espace-compte`)

Bloc « Mon compte » de `/mon-espace/securite`. Les deux actions exigent une connexion
de moins de 10 minutes (même reconfirmation par code que le mot de passe, §4.2). Un
compte de l'équipe (`ulysse.members`, par `user_id` ou email exact) ne les voit pas :
`GET moi` renvoie `compte.equipe`.

**Suppression du compte (RGPD)** — `DELETE /api/v1/espace/moi`
`{ conservationComprise: true, confirmation: 'SUPPRIMER' }` (`moi.delete.js`,
`espaceComptes.js`, règles pures dans `espaceCompte.js`).
- Le serveur revérifie : connexion récente (`amr` du jeton, sinon 403
  `raison: connexion_ancienne`), double confirmation (case + mot, sinon 400), puis
  **refuse tout membre d'Ulysse** (403 ; une erreur de lecture de `ulysse.members` vaut refus).
- Effacé AVANT le compte (après, plus rien ne relie un profil à la personne ; tout
  est rejouable si `deleteUser` échoue) — décidé avec Alex le 22/10/2026 :
  - les profils remplis **pour soi** (`traveler_profiles.user_id` = le compte), voyages
    à venir compris, et leurs copies dans `traveler-files` ; une ligne `suppression`
    par profil dans `traveler_file_access` (`scan_path` renseigné si une copie l'était) ;
  - le consentement `visible_groupe` des places du compte, remis à faux.
- Puis `auth.admin.deleteUser` (définitif). Clés étrangères vérifiées en base :
  `client_account_links`, `client_link_codes`, `trip_document_views` en CASCADE ;
  `deal_travelers.user_id` / `invited_by`, `traveler_profiles.user_id` / `updated_by`,
  `traveler_file_access.acteur_user_id`, et les tables `ulysse.*` en SET NULL.
- **Restent** : deals AC, réservations, paiements, factures (obligation comptable, dit
  au client avant et après) ; les profils remplis par le titulaire pour ses proches ;
  l'email d'invitation posé sur une place. Les cases AC « Passeport reçu » restent
  cochées : pour un départ à venir, le conseiller redemande le passeport.
- Revenir avec la même adresse recrée un compte vide qui retrouve les réservations
  (rattachement par email) : c'est dit au client. Ses autres droits renvoient à
  `/politique-de-confidentialite`.

**Changement d'email du compte** — appel direct à Supabase Auth, comme le mot de passe :
`updateUser({ email })` puis `verifyOtp({ type: 'email_change' })` pour **chaque**
adresse (le premier code ne renvoie qu'un message, le second la session). L'email AC
n'est jamais touché ; les liens (`ac_contact`) survivent. Comme `GET moi` rejoue le
rattachement par email, les dossiers réservés avec la **nouvelle** adresse (vérifiée)
s'ajoutent — choix d'Alex ; pour toute autre adresse, « Retrouver un dossier ». Le
client est prévenu que nos emails de réservation partent toujours à l'ancienne adresse.

**Réglages Supabase Auth à faire** : « Secure email change » activé ; modèle
« Change Email Address » affichant `{{ .Token }}` (codes, pas liens). Sans le premier,
seule la nouvelle adresse confirme (l'interface le gère). Limite connue : un membre de
l'équipe peut appeler `updateUser` lui-même ; seule l'interface le lui cache.

**Démo** : changement d'email avec `123456` aux deux adresses (`pris@email.fr` = adresse
déjà prise) ; suppression effaçant session, mot de passe et profil de la place 1 ;
une adresse en `@odysway.com` joue un membre de l'équipe.

Piège : un fichier de `server/utils` ne peut pas importer `app/utils` (Nitro calcule le
chemin depuis `.nuxt/dev` → 500 sur tout le site). L'inverse marche (Vite) :
`app/utils/espaceReglesCompte.js` importe `server/utils/espaceCompte.js`.

## 5. Vérifier son travail

- `npm run test:unit` (règles pures `tests/unit/espace*.test.mjs`).
- `npx nuxt prepare` puis `npx eslint <fichiers>` (sans `prepare`, les auto-imports
  Nitro sortent en `no-undef`).
- `npx nuxt build` : seul moyen de voir les pièges d'auto-import du build Vercel.
- Sans compte réel, l'interface se vérifie en injectant une session factice dans
  `localStorage['odysway-espace']` et en interceptant `fetch` vers `/api/v1/espace/*`.
