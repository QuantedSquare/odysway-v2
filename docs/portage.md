# Portage : état des lieux technique

Document de référence du chantier portage (fichier « Portage – Missions Alex », missions A à G).
Mis à jour par chaque lot du plan. Dernière mise à jour : 08/12/2026 (Lot 7a).

Le portage : un **porteur** externe (prof de yoga, photographe, guide…) vend son propre séjour ;
Odysway en est l'organisateur légal, encaisse et reverse. À terme le portage vivra uniquement sur
odysway.com ; aujourd'hui il traverse cinq outils.

| Outil | Rôle |
|---|---|
| portage-agence-voyage.com (dépôt privé `romainodysway/portage-agence-voyages`, Cloudflare Pages) | Site vitrine + **espace organisateur** du porteur. Presque toute la logique est dans `functions/api/espace.js`. |
| Airtable, base « Portage - Odysway » | Suivi interne : pipeline des porteurs (table Projets), postes de coût, dates proposées, factures prestataires, frais. |
| Sanity (`voyage` avec `portage: true`) | La page publiée `odysway.com/portage/<slug>`. |
| Supabase (BMS) | `travel_dates`, `booked_dates`, miroir AC. |
| ActiveCampaign | Pipeline 7 « Portage » (ex-« Partenaires ») et emails aux voyageurs. |

## Règle de la pipeline AC 7 (mission A4)

> Un deal entre en pipeline 7 de **deux façons** : (1) le site le crée directement à l'étape 87
> quand le voyage est coché `portage` **et** « sur-mesure » seul dans Sanity (document publié) ;
> (2) l'**automation AC « Portage » (n° 94)** le déplace en 7 quelques secondes après sa création
> en pipeline 1 ou 2, selon sa propre condition (segment 493, à lire dans l'interface AC). Il reste en 7
> après paiement (84 acompte, 85 solde) ; l'étape 86 « Solde en retard » n'est posée que par l'automation.

### (1) Le code du site

- Règle pure : `shared/portage.js` (`estVoyagePortage`, `prefixeTypeVoyage`), réexportée pour le site par `app/utils/portage.js`.
- Lecture Sanity : `server/utils/portage.js` (`estVoyagePortage(slug)`, client sans jeton, donc documents publiés seulement, sans CDN). Si Sanity ne répond pas, le deal naît en pipeline 1 et une alerte part sur #portage-odysway.
- Étapes : `server/utils/pipelines.js` (`creationPortage`, `apresPaiement`, `etapePaiementNonAcheve`, `etapeOption`, `optionASignaler`).
- Appelants : `server/api/v1/booking/[slug]/date/[dateId]/kickstart.post.js` (tunnel), `server/api/v1/ac/deals/index.post.ts` (devis, newsletter), `server/api/v1/stripe/index.post.js` (étape 88), `server/utils/stripe.js` et `server/utils/alma.js` (après paiement), `server/utils/activecampaign.js` (`updateDeal` retire l'étape 27 d'un deal en 7), `server/api/v1/webhooks/booking/cronjob.js` (options expirées).
- Le préfixe `travel_type_prefix = 'PORTAGE'` suit la même règle depuis le Lot 0 (`server/utils/departures.js`, posé au premier paiement s'il est vide). Avant, il ne testait que `portage`.

### (2) L'automation AC « Portage » (n° 94)

Relevée le 03/12/2026 via l'API AC (lecture seule) :

- Créée le 16/11/2026, active, modifiée pour la dernière fois le 02/12/2026. 223 entrées.
- Déclencheurs : « deal ajouté » en pipeline 1 **et** en pipeline 2.
- Condition racine : segment 493. **L'API n'expose pas son contenu** : à relire dans AC (on suppose un filtre sur le titre ou le slug des voyages concernés).
- Actions : propriétaire 3 ; étape 7/87 ou 7/88 pour un prospect, 7/84 pour un deal en Voyageurs ; emails de confirmation propres à certains voyages (« Boxe Thai Portage », « Egypte Dauphin Portage », « Stage de chant en Grèce ») ; relances de solde à J-40 (avec ou sans assurance) ; à J-35, étape 86 « Solde en retard » et notification interne, sinon 85.

Conséquence : des voyages **non cochés portage** dans Sanity arrivent quand même en 7, et le code
ne les y crée pas lui-même. Toute règle « deal portage » qui ne lit que Sanity les manquera
(Ulysse les voit déjà via le badge « N en pipeline 2 »).

### Cas à trancher par l'équipe (Sataya et autres)

Relevé du 03/12/2026 (miroir `activecampaign_deals` et `deal_historique`).

**Décision d'Alex du 08/12/2026** : `immersion-armoni` (Sataya, Marion Aulong), `stage-chant-grece` et
`koh-samui-training-camp-dom` **sont des portages**. À faire, après validation du dry-run
`scripts/portage-reprise-dates.mjs` (section « Voyages à passer en portage ») :
cocher `portage` dans Sanity (les trois sont déjà « sur-mesure » seul), relier leur fiche porteur
(champ `porteurs`, PR #338), puis basculer en pipeline 7 leurs deals encore en 1 ou 2 (66 au 08/12/2026 :
36 Sataya, 28 chant Grèce, 2 Koh Samui), à la main. Une fois cochés, le webhook Sanity pose `PORTAGE` et
les porteurs sur leurs dates futures ; relancer ensuite le script avec `--slug` pour la référence.

| Slug | Coché portage (Sanity) | Comment les deals arrivent en 7 | Deals en 7 | À décider |
|---|---|---|---|---|
| `immersion-armoni` (« Nager avec les dauphins sauvages de Sataya… avec Marion Aulong ») | Non (à cocher) | Bascule 2 → 7 les 16 et 18-19/11 (à la main ou automation), puis, depuis le 19/11, création en 1 → 7/87 en 1 à 5 s (automation 94) | ≈ 20 | **Décidé (08/12) : portage.** Cocher `portage` (la page passe de `/sur-mesure/` à `/portage/`, avec une redirection 302 automatique), relier le porteur, basculer les deals restés en 1/2. |
| `stage-chant-grece` | Non (à cocher) | Bascule 2 → 7 le 16/11 (31 deals) et le 20/11 (2 deals, 6 h après création) | 34 | **Décidé (08/12) : portage.** Référence BMS « [TRIBUS] Grèce » à renommer au format portage. |
| `koh-samui-training-camp-dom` | Non (à cocher) | Bascule 2 → 7 le 16/11 (7 deals) ; les deals créés avant l'automation sont restés en 1/2 | 7 | **Décidé (08/12) : portage.** |
| `sejour-trek-bien-etre-maroc` | Document publié introuvable | Créé directement en 7/87 le 05/11 (le drapeau était coché à ce moment-là) | 1 | Voyage supprimé ou renommé ? Deal à classer. |
| `benesta-in-the-city`, `retraite-yoga-au-maroc-nyou`, `the-icon-escape-marrakech` | Oui | Code du site (créés directement en 87) | — | Rien. |

Le 17/11, des deals de voyages Odysway (`retraite-méditation-inde`, `voyage-hiver-laponie-finlande`,
`trek-tour-annapurna-nepal`, `costarica-sur-mesure`) ont été déplacés en 7/87 puis ressortis : cela
correspond à la mise au point de l'automation (déclencheurs modifiés le 17/11 à 11 h).

Voyages cochés portage (03/12/2026) : `benesta-in-the-city`, `retraite-yoga-au-maroc-nyou`,
`voyage-de-folie`, `the-icon-escape-marrakech`, `au-rythme-du-desert`, plus les tests `linda-test`
(publié) et `alex-et-yuzu-au-japon`.

## Dates portage dans Supabase (Lot 7a : E1, E2, E3 côté BMS, F4)

Une date est « portage » quand `travel_dates.travel_type_prefix = 'PORTAGE'`. Ulysse (Lot 7b) la
sélectionne ainsi, et filtre par porteur avec `porteur_ids` (ids Sanity des documents `porteur`).

**Règles** (pures, `shared/portage.js`, testées dans `tests/unit/portage.test.mjs`) :

- `prefixeTypeVoyage(voyage)` : `PORTAGE` si portage **et** sur-mesure seul (règle de la pipeline 7), sinon `GIR`, `PRIVAT` ou `SUR-MESURE` selon le premier type de disponibilité.
- `champsTypeDate(voyage)` : `{ travel_type_prefix, porteur_ids }` ; `porteur_ids` vide hors portage.
- `referencePortage({ porteurs, destination })` : « Portage - Nom du porteur - Destination », plusieurs porteurs joints par « & » (le premier est le principal). `referenceDatePortage(voyage)` garde une `bmsReference` Sanity déjà au bon format (on peut y mettre une ville : « Portage - Morgane Hilgers - Marrakech »), sinon la calcule avec `destinations[0]` ; `null` si le porteur n'est pas relié.
- `majDatesFutures(dates, voyage, aujourdhui)` : dates à réécrire après un changement du voyage (futures, non supprimées, qui diffèrent).
- `titreDossierDepart(prefixe, reference)` : début du titre du dossier de départ en pipeline 4 (« PORTAGE | Portage - … », suivi des dates).

**Où c'est écrit** (I/O : `server/utils/datesVoyage.js`, lecture du voyage **publié**, sans jeton) :

| Moment | Champs |
|---|---|
| Création (`POST /api/v1/booking/add-date`, aussi appelé par le pont Ulysse `creerDate`) | préfixe, `porteur_ids`, et `bms_reference` pour une date portage dont la référence est calculable |
| Modification (`PUT /api/v1/booking/[slug]/date/[dateId]`) | préfixe et `porteur_ids` à chaque enregistrement |
| Rattachement à un autre slug (même `PUT`) | recalculés pour le nouveau voyage, référence comprise (effacée si non calculable : `departures.js` la relit au premier paiement) |
| Webhook Sanity (`revalidate.post.ts`, tout voyage publié) | préfixe et `porteur_ids` des dates **futures** non supprimées qui diffèrent ; journal `date_activity_log` (« Webhook Sanity ») ; la référence n'est pas touchée |
| Premier paiement (`departures.js`) | inchangé : complète préfixe et référence s'ils sont vides |

Ces valeurs ne viennent **jamais** du corps de la requête. Sanity injoignable ou slug inconnu : la date
est créée ou modifiée sans y toucher. Tant que la migration `20261203190000_travel_dates_porteur_ids.sql`
n'est pas appliquée, les écritures sont rejouées sans `porteur_ids` (avertissement dans les logs).

Le voyage est lu par une projection minimale (`PROJECTION_VOYAGE_DATE`) : à remplacer par
`contextePortage(slug)` (Lot 1b) quand il exposera aussi `availabilityTypes`, `bmsReference`, les ids des
porteurs et la destination.

**Liens** : les liens de réservation et de paiement passent par `travel_dates.id` (`date_id`,
`/checkout?date_id=…`, `booked_dates.travel_date_id`), jamais par la référence BMS : la renommer ne casse rien.
La référence n'apparaît que dans Ulysse et dans le titre du dossier de départ AC (pipeline 4), que le script
de renommage met à jour.

**Scripts** (dry-run par défaut, `--appliquer` après validation d'Alex, idempotents, `--rapport <fichier.md>`) :

```bash
node --env-file=.env scripts/portage-reprise-dates.mjs
```

Reprise F4 des 5 portages réels : préfixe, `porteur_ids`, référence de toutes leurs dates non supprimées,
et liste des deals en pipeline 2 posés sur ces dates (à basculer en 7 à la main, le script ne déplace rien).
Plus les 3 voyages décidés portage le 08/12/2026 et pas encore cochés dans Sanity : champs Sanity à poser,
dates futures calculées comme si le voyage était coché, et tous leurs deals encore en pipeline 1 ou 2.
Cette partie reste une simulation, jamais écrite, même avec `--appliquer`.

```bash
node --env-file=.env scripts/portage-renommage-references.mjs
```

Renommage E3 : `voyage.bmsReference` (publié, et brouillon s'il existe), `travel_dates.bms_reference` et
titre AC des dossiers de départ pipeline 4, pour tous les voyages portage publiés (`--slug` pour en viser un).

Relevé dry-run du 03/12/2026 : aucun porteur n'est encore relié dans Sanity (Lot 1 pas déployé), donc
seule `the-icon-escape-marrakech` a une référence cible (déjà au bon format, posée sur sa date) ; la reprise
poserait `PORTAGE` sur 3 dates (voyage-de-folie, the-icon-escape-marrakech, au-rythme-du-desert) ;
aucun deal en pipeline 2 sur ces dates (10 deals, tous en 7). À relancer une fois les porteurs reliés.

Tables de l'espace porteur odysway-v2 (`portage_porteurs`, `portage_pages`, `portage_propositions_dates`) :
**gelées** (décision du 02/12/2026, E5 reportée), rien n'y est développé ni écrit de nouveau.

## Les 14 flux déjà en place (mission A2)

Numéros de ligne : `functions/api/espace.js` du dépôt portage au commit `95a86bf` (02/12/2026), sauf mention contraire.

| N° | Flux | Où dans le code |
|---|---|---|
| 1 | Formulaire du site, puis fiche Projets avec lien d'espace et lien d'appel | `functions/api/lead.js` (formulaire portage-agence-voyage.com) ; `functions/api/lead-odysway.js` (formulaire odysway.com/portage, **aucun relais branché** : odysway-v2 n'appelle pas encore ce point d'entrée) ; création dans `lib/portage.js` (`createLead`) |
| 2 | 5 emails automatiques depuis portage@odysway.com | Automatisations Airtable (hors code) |
| 3 | « Prendre rendez-vous » passe la fiche en « Call à faire » | `functions/api/rdv.js` (seulement sur un vrai clic, en-têtes `Sec-Fetch-*`) |
| 4 | Saisies de l'espace enregistrées dans Projets, Postes de coût et Dates | `espace.js` : actions `projet` (960), `pricing` (1145), `page` (1204), `date` (1426) |
| 5 | Brouillon Sanity du voyage | `createSanityDraft` (350) : `drafts.voyage-portage-<recId>`, `portage: true`, sur-mesure seul, `bmsReference: PORTAGE-<slug>`, `robotsIndex: false` |
| 6 | Contrat généré, signé en ligne, données figées | action `signer` (1103) ; `static/espace/remplir-contrat.js` |
| 7 | Publication de la page `odysway.com/portage/<slug>` | `publierVoyage` (510), lancé après la signature. **À vérifier** : le jeton Sanity est Contributor (brouillons seulement), la publication automatique peut donc échouer et basculer en « à publier à la main ». |
| 8 | Dates créées dans le BMS | `ouvrirDatesBMS` (594) : insert direct `travel_dates` avec la clé `service_role` (`published`, `status: soon_confirmed`, `is_custom_travel: true`, `early_bird: false`, `last_editor: espace-portage`). **N'écrit ni `travel_type_prefix` ni `bms_reference`** (posés au premier paiement). Appelé aussi sur chaque GET de l'espace. |
| 9 | Supplément chambre individuelle | Écrit dans Sanity `pricing.indivRoomPrice` par `createSanityDraft`, lu par le tunnel (`app/utils/voyageBuilders.js`) |
| 10 | Inscrits, options et encaissé visibles par le porteur | `inscritsBMS` (643) : lit `booked_dates` et `deal_historique` (dernier `total_paid` par deal), avec la clé `service_role` |
| 11 | Factures prestataires, frais, IBAN | actions `facture` / `frais` (1343), `rib` (1472, code à 6 chiffres) |
| 12 | Pipeline AC 7 | Code odysway-v2 **et** automation AC 94 (voir plus haut) |
| 13 | Miroir AC vers Supabase | `server/utils/dealMirror.js`, trigger `deal_historique_trg` |
| 14 | Connexion à l'espace | `functions/api/connexion.js` (Google, lien par email) ; jeton permanent `?t=` (`lib/portage.js`, `newToken`) |

## Anomalies connues (Lot 0)

- **Deux sources pour la pipeline 7** : le code et l'automation 94 (voir plus haut). L'étape 86 n'est jamais posée par le code.
- **Voyageurs portage absents de l'Espace Voyageur** : `dealVisible` (`server/utils/espaceVoyageur.js`) ne retient que la pipeline 2, ou la 1 avec réservation. Point à trancher avec l'équipe (plan, Lot 4).
- **Préfixe PORTAGE** : seulement 2 dates l'avaient (benesta, nyou), les dates créées à la main ne le recevaient qu'au premier paiement. Corrigé par le Lot 7a (voir « Dates portage dans Supabase ») ; reprise des dates existantes : `scripts/portage-reprise-dates.mjs`.
- **Repli silencieux en pipeline 1** si Sanity est injoignable : une alerte Slack existe depuis le Lot 0.
- **Titre de pipeline mixte dans le miroir** : « Partenaires » sur les anciennes lignes, « Portage » sur les nouvelles (pipeline renommée dans AC).

## Ce qui reste manuel (mission A3)

À compléter par Alex après le test de bout en bout avec une fiche de test (une capture par problème).
Liste connue au 30/11/2026, d'après `PROCESS_PORTAGE.md` :

- Validation du projet (sauf « oui » partout à l'étape 1), relecture de la page, case « RC Pro validée ».
- « Inscrits » et « Encaissé (€) » de la table Dates, et la table Inscrits, saisis à la main côté équipe.
- Factures et frais : vérification, statut, paiement.
- Page qui ne se publie pas seule : publication et collage du lien à la main.
- Projets saisis à la main dans Airtable : script `generer_jetons.js`.
