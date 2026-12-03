# Odysway v2

French travel agency booking platform specializing in immersive travel experiences. Single language (French). Production at https://odysway.com.

## Stack

- **Frontend**: Nuxt 4.1.3 (Vue 3), Vuetify 3.11, SCSS (Gordita font)
- **Backend**: Nitro server (integrated with Nuxt), Supabase PostgreSQL
- **CMS**: Sanity v2 (48 schema types, dataset: production, project: nu6yntji)
- **Payments**: Stripe (checkout sessions, webhooks), Alma (BNPL 3x)
- **CRM**: ActiveCampaign (113 custom deal fields, pipelines for sales + departures)
- **Email**: Brevo (transactional emails, newsletter lists)
- **Insurance**: Chapka API (CAP-EXPLORER / CAP-EXPLORACTION products)
- **Search**: Algolia (voyage/destination/region indexing)
- **Analytics**: GTM + GA4, Hotjar
- **Auth**: JWT sessions + Google OAuth (booking management, @odysway.com or superadmins)
- **Hosting**: Vercel with ISR (1-5 day revalidation by route type)

## Project Structure

```
app/
  pages/              # ~30 route files (voyages, destinations, blog, checkout, devis, booking-management...)
  components/         # Vue 3 components (Funnel/, Devis/, content/Voyages/, booking/, OgImage/, tracking/)
  composables/        # ~18 composables (useGtmTracking, useSeo, useStepperDeal, useTravelDates...)
  utils/              # Helpers (bookingApi, voyageBuilders, structuredData, pricing, formatDate...)
  layouts/            # default, homepage, funnel, booking, blank, voyage, simple-pages, no-faq
  middleware/         # booking-management auth, old link redirections
  plugins/            # vuetify.js, analytics.client.ts, vue-dompurify-html.js
  assets/scss/        # main.scss (typography, utilities), _fonts.scss (Gordita)

server/
  api/v1/             # 60+ Nitro API endpoints
    ac/               # ActiveCampaign (contacts CRUD, deals CRUD, webhooks)
    auth/             # Google OAuth login/callback, JWT session check/logout
    booking/          # Travel dates, booked dates, options, availability
    checkout/         # Payment session creation
    stripe/           # Stripe checkout + payment webhooks
    alma/             # Alma BNPL payment creation
    insurance/        # Chapka quote
    webhooks/         # Sanity revalidation, Stripe/Alma callbacks, cronjobs
    search/           # Algolia voyage search, embedding search
    brevo/            # Email operations
  utils/              # Service clients (auto-imported via nitro.imports.dirs)
    activecampaign.js # AC API client (113-field mapping, deal CRUD, price recalculation)
    stripe.js         # Stripe client (checkout sessions, customers, coupons)
    supabase.js       # Supabase client (travel_dates, booked_dates queries)
    booking.js        # Booking logic (status computation, seat management)
    departures.js     # Departure pipeline management
    alma.js           # Alma BNPL client
    chapka.js         # Chapka insurance client (SHA1 auth, quotes, notifications)
    brevo.js          # Brevo email client (contacts, lists, templates)
    algolia.ts        # Algolia indexing
    bookingAuth.js    # JWT auth + Google OAuth helpers
    bookingSession.js # Session management
    types/            # Zod schemas (contact.ts, deal.ts, insurance.ts)

cms/
  schemaTypes/        # 48+ Sanity schema definitions (voyage, destination, blog, checkout...)
  scripts/            # Data migration scripts (historical ButterCMS -> Sanity)
```

## Conventions

- **ESLint**: 2-space indent, single quotes, no semicolons, no trailing commas, eqeqeq, require-await
- **Vue SFC order**: `<template>` then `<script setup>` then `<style scoped>`
- **Composables**: `use` prefix, .js files, return object with refs/functions
- **API routes**: Nitro file-based routing with verb suffix (`.get.js`, `.post.ts`)
- **Validation**: Zod schemas in `server/utils/types/`
- **Money**: All monetary values in euro CENTS (integers), never floats
- **Images**: `<NuxtImg>` with sanity provider, always set width/sizes for responsive
- **Data fetching**: `useSanity()` + `groq` for CMS, internal API via fetch/apiRequest
- **All user-facing text**: French, no i18n library, content from Sanity or hardcoded

## Key Business Flows

1. **Booking funnel**: Voyage page -> Select date -> Devis form (traveler info) -> Creates AC deal + booked_date in Supabase -> Checkout (Stripe or Alma) -> Confirmation
   - Resuming an existing booking (`?booked_id=` link, or the date's localStorage entry) is checked first (`POST /api/v1/booking/booked_date/reprise`, rule in `server/utils/repriseReservation.js`, enforced again in `update-with-bms`): someone else (other email AND other first or last name) never takes over a deal, they get a fresh booking; the contact of a paid deal never changes from the funnel. A paid booking is never resumed by the date buttons (`booking-exists`) nor turned into an option.
2. **Payment types**: deposit (30% + insurance), full, balance (remaining), custom
3. **Post-payment webhook cascade**: Stripe checkout.completed -> update Supabase booked_dates -> update AC deal value -> notify Chapka insurance -> send Slack alert
4. **Booking management**: Internal dashboard at /booking-management (Google OAuth, @odysway.com only)
5. **Content publishing**: Sanity update -> webhook -> Vercel ISR revalidation + Algolia index sync
6. **Portage**: a Sanity voyage « sur-mesure » only + `portage: true` is served on `/portage/<slug>` (link only, bookable dates). The funnel (`kickstart`, `POST /ac/deals`) creates its deals in pipeline 7 (`server/utils/portage.js` reads the flag, pure rule in `shared/portage.js`, also used for `travel_type_prefix = 'PORTAGE'` and `travel_dates.porteur_ids`, set on every date from the published voyage, see `travel_dates`); the AC automation « Portage » (n° 94) ALSO moves deals of some unflagged voyages from 1/2 into 7 and sets stage 86 (`docs/portage.md`); payments keep them there, and so does an option (stage 27 « A posé une option » is pipeline 1: `updateDeal` drops it for a pipeline-7 deal, `pipelines.etapeOption`). `enrich` never sends the funnel's `group: '1'`. Requests from the `/portage` landing form: `partnership_requests`, followed in Ulysse (page Portage). Slack alerts (landing requests, Espace porteur pages, pipeline-7 sign-ups) go to #portage-odysway (`SLACK_URL_PORTAGE`, `slack.urlPortage()`, #devis if unset).
7. **Departure management**: AC pipeline 4 (Gestions Departs), auto-creates departure deals, links travelers
8. **« +1 qui fait baisser la marge »**: when the margin grid makes one more traveller LOWER the group's total margin (Pérou: 4 pax 1 648 €, 5 pax 1 300 €), `travel_dates.plus_un_regle` decides (set from Ulysse's date fiche): `libre` (default), `par_deux` (the funnel and the payment/option routes refuse with 409 `PLUS_UN_PAR_DEUX` and give the minimum seats that keep the margin), `supplement` (the booking pays the lost margin, or `plus_un_supplement` €, stored on `booked_dates.supplement_plus_un` in cents and added by `recalculatTotalValues`; lifted — removed from the balance — once paid seats reach `supplement_plus_un_seuil`, checked on every seat recount). Pure rules `shared/plusUn.js`, I/O `server/utils/plusUn.js`, public decision `GET /api/v1/booking/date/:dateId/plus-un?places=N` (never returns margins). Counted on PAID seats only.

## Ulysse endpoints (`/api/v1/ulysse/`)

Ulysse (the back-office replacing /booking-management) calls these with `x-ulysse-service-token` and `x-ulysse-user` ONLY (`requireUlysseService`, no booking session fallback). They serve its « Docteur » (deal health):
- `GET deals/:dealId/paiements` — Stripe PaymentIntents found by `metadata['dealId']` (bank transfers pending included) and Alma payments via `alma_ids.deal_id`. Read-only.
- `POST deals/:dealId/corriger` — fix whitelisted fields (`server/utils/correctionDeal.js`), 409 if AC no longer holds the `avant` values, AC note signed by the Ulysse user, mirror row rewritten at once (`dealMirrorSync`).
- `POST deals/:dealId/encaissement` — offline payment (chèque vacances, chèque…) added to `alreadyPaid`; idempotent through a marker in the AC note, 409 if `alreadyPaid` changed.
- `POST dates/:dateId/recompter`, `POST booked/:bookedId/places` — seat recount, booked places aligned.
- `POST alma/rattacher` — one-off backfill of `alma_ids.deal_id` (read-only at Alma).
- `POST deals/:dealId/recalculer` — reruns `recalculatTotalValues`, signed AC note, mirror rewritten (ARG-01/02).
- `POST deals/:dealId/resynchroniser` — rewrites the deal's mirror row from AC (CYC-11). Read-only at AC.
- `POST dates/:dateId/dossier-depart` — resyncs the pipeline-4 departure deal (value, travellers, stage), same computation as each payment (`departures.resyncDepartureDeal`, RES-11).
- `GET deals/:dealId/notes` — the deal's AC notes, for the Docteur's timeline.
- `GET dates/:dateId/profils` — Espace Voyageur profiles of every traveller booked on the departure, **passport/ID numbers decrypted** (they are needed to issue tickets). Each profile read is logged in `traveler_file_access` (`consultation`, actor = `x-ulysse-user`). Deals whose travellers were never read are synced from AC on the fly. Ulysse gates it behind its restricted right `profils-voyageurs`.
- `GET dates/:dateId/profils/:placeId/piece` — 60 s signed URL to a traveller's ID copy (the place must belong to a booking of that departure), logged (`lecture`).
- `GET dates/:dateId/documents`, `POST dates/:dateId/documents` (creates an unpublished `trip_documents` row + signed upload URL; scope = whole departure, or `dealId` booked on it), `PUT documents/:documentId` (title, visibility, `disponibleLe`, `publie` — publishing checks the file was received, 409 otherwise), `DELETE documents/:documentId` (soft delete + file removed), `GET documents/:documentId/lien` (60 s URL for staff review).
- `GET dates/:dateId/annonce` — preview of the clients' announcement: published, available, not-yet-announced documents, each address with the documents it would get, send mode (`ESPACE_NOTIFICATIONS`). Writes nothing.
- `POST dates/:dateId/annonce` `{ documentIds }` — sends only those documents (seen in the preview), ONE recap email per address, journal per (document, email) in `trip_document_notifications`, idempotent; 409 when sending is off. Publishing a document sends nothing.
- `POST porteurs/:porteurId/invitation` `{ nom, email, envoyer? }` — Espace porteur magic link (`porteurLien.js`, 30 days), Brevo email unless `envoyer: false`; returns `{ lien, envoye }`. `POST porteurs/:porteurId/revocation`, `GET porteurs/:porteurId/espace` (invitation + pages).

## Espace porteur (`/espace-porteur`)

A porteur (`ulysse.porteurs`) invited from Ulysse writes their portage page without Studio access. Magic link `?t=<porteurId>.<exp>.<hmac>` exchanged for an httpOnly cookie (`server/utils/espacePorteur.js`). Draft in `portage_pages`, autosaved; images go to Sanity assets; the preview (`/espace-porteur/apercu/:id`, iframe) renders `PortagePageContent`, the same component as `/portage/<slug>`. Submission writes `drafts.voyage-portage-<pageId>` (`shared/portagePage.js` maps only the porteur's fields; slug, BMS reference, destinations, prices stay Odysway's) + Slack alert. Odysway completes and publishes in the Studio; status becomes `publie` when the published doc exists with no draft.

Dates (`/espace-porteur/dates/:pageId`, `server/utils/datesPorteur.js`, rules in `shared/portageDates.js`): the porteur proposes dates (`portage_propositions_dates`) and sees each departure's fill rate (counts only, never who signed up). Odysway accepts in Ulysse › Portage › Dates proposées, which creates the `travel_dates` row through the pont (never `is_custom_travel`: `/portage/<slug>` only lists dates with `is_custom_travel = false`), then calls `POST /api/v1/ulysse/portage/propositions/:id/decision` (Brevo email to the porteur).

## Pipeline logic — the most important concept

`pipeline_id` is the primary segmentation axis for deals. Understand this before writing any dashboard.

| `pipeline_id` | `pipeline_title` | Meaning |
|---|---|---|
| `1` | Prospects | Prospects pipeline. A deal here represents a traveler who has expressed interest (quote request, contact form, etc.) but has not yet paid. |
| `2` | Voyageurs | Converted client pipeline. A deal moves here when the client makes their **first payment**. This is the authoritative signal for a conversion. |
| `3` | Corbeille | Trash / archived. Exclude from all reports. |
| `4` | Gestions Départs | Operational departure management — one deal per departure (« dossier de départ »). Mirrored since 09/2026 (Docteur d'Ulysse). **Never aggregate with pipelines 1/2: each traveller also has their own deal there.** |
| `7` | Portage (ex-Partenaires) | Travellers of **portage** voyages (an external guide — yoga teacher, photographer… — sells their own stay, Odysway carries it). Deal born in 87 « Inscription commencée (non payé) », 88 « Paiement CB non achevé », then 84 Acompte réglé / 85 Solde réglé, 86 Solde en retard. Stays in 7 after payment (`server/utils/pipelines.js`). **Revenue tracked apart: not a pipeline-2 conversion.** |

## Supabase Tables

### `travel_dates`
Departure slots for each voyage. Has two layers of fields: real values (used internally) and `displayed_*` overrides (shown to users).
- `id` uuid PK
- `travel_slug` varchar — links to Sanity voyage
- `departure_date`, `return_date` date
- `min_travelers`, `max_travelers`, `booked_seat` int
- `starting_price`, `flight_price` numeric
- `include_flight`, `early_bird`, `last_minute`, `is_custom_travel`, `is_indiv_travel` bool
- `badges` text
- `status`, `displayed_status` text
- `displayed_min_travelers`, `displayed_max_travelers`, `displayed_booked_seat` int
- `displayed_starting_price` numeric
- `displayed_include_flight`, `displayed_early_bird`, `displayed_last_minute` bool
- `displayed_badges` text
- `custom_display` bool — when true, use `displayed_*` values instead of real ones
- `closing_days` bigint — days before departure when booking closes
- `co_filling` int — co-filling seat count
- `published`, `deleted`, `is_test` bool
- `departure_id` text — links to AC departure deal
- `bms_reference` text — portage dates: « Portage - Porteur(s) - Destination » (`referencePortage`, `&` between several porteurs), set at creation; other dates: voyage `bmsReference`, cached by `departures.js` at first payment
- `travel_type_prefix` text — `prefixeTypeVoyage(voyage)` (`shared/portage.js`): `PORTAGE` (portage + sur-mesure only, same rule as pipeline 7), else `GIR` / `PRIVAT` / `SUR-MESURE` from the first `availabilityTypes`. Set from the published Sanity voyage by `add-date` (also Ulysse's `creerDate`), every `[dateId].put.js` save (recomputed on re-attach to another slug, with the reference), and the Sanity webhook (`revalidate.post.ts`: future non-deleted dates of a changed voyage). Never read from the request body. I/O: `server/utils/datesVoyage.js`
- `porteur_ids` text[] (default `{}`, GIN index) — Sanity ids of the voyage's `porteur` documents (`voyage.porteurs[]._ref`), portage dates only (empty otherwise); written with `travel_type_prefix`. Filter: `porteur_ids @> array['<id>']`. Migration `20261203190000_travel_dates_porteur_ids.sql`
- `last_editor` text, `updated_at` timestamptz

### `booked_dates`
Booking records — one row per booking linked to an AC deal and a travel date.

| Column | Type | Description |
|---|---|---|
| `id` | uuid | Part of composite PK with `deal_id`. |
| `deal_id` | bigint | UNIQUE. Joins to `activecampaign_deals.id`. |
| `travel_date_id` | uuid | Joins to `travel_dates.id`. |
| `booked_places` | bigint | Seats consumed by this booking. |
| `payment_type` | text | `'deposit'`, `'full'`, `'balance'`, `'custom'`. |
| `transaction_id` | text | Stripe or Alma transaction id. |
| `is_option` | boolean | Reservation option (not yet paid). |
| `expiracy_date` | date | Option expiry date. |
| `option_origine` | text | Where the option was placed (`POST /booking/booked_date/option`): `debut_funnel` (« Coordonnées » step), `fin_funnel` (« Paiement » step), `back_office`. `null` before 19/10/2026. Kept after payment or expiry. |
| `deleted`, `is_test` | boolean | **Always filter these out.** |
| `created_at` | timestamptz | Booking creation time. |

### `deal_historique`
History of deal movements since 19/10/2026, written by the trigger `deal_historique_trg` on `activecampaign_deals` (every mirror writer is covered, no app code). One row per mirror write that changes `pipeline_id`, `stage_id`, `status`, `current_step`, `owner_id`, `total_paid` or `deleted`; an identical rewrite writes nothing. The trigger never blocks the mirror (errors become a Postgres WARNING).
- `deal_id`, `contact`, `survenu_le` (mirror time), `ac_mdate`, `evenement` (`creation` = first write in the mirror, `mouvement`), `changements` text[].
- State after the change: `pipeline_id`, `pipeline_title`, `stage_id`, `stage`, `status`, `current_step`, `owner_id`, `seller`, `total_paid`, `deleted`. `avant` jsonb: previous values of the changed fields.
- Limit: webhook bursts are merged (`ac_deal_sync_queue`), two funnel steps a few seconds apart may leave one row. Nothing before 19/10/2026.
- Replicated to the dashboard project (`supabase/dashboard/08_deal_historique.sql`).

---

### `activecampaign_clients`
Mirror of AC contacts for local lookup.

| Column | Type | Description |
|---|---|---|
| `id` | bigint | Internal id. Part of composite PK with `email`. |
| `contact` | bigint | AC contact id. **Join to `activecampaign_deals.contact` on this column.** Has UNIQUE constraint. |
| `email` | varchar | Email address. |
| `firstname`, `lastname` | varchar | Names. |
| `phone` | text | Phone number. |
| `birthdate` | timestamp | Date of birth. |
| `city`, `zip_code`, `address` | varchar/bigint/text | Postal info (often partial). |
| `iso_contact` | text | Client's country ISO. |
| `tags` | text[] | AC tag labels assigned to the contact. |
| `optin_newsletter` | boolean | Newsletter subscription flag. |
| `created_at`, `mdate`, `updated_at` | timestamptz | Timestamps. |

### `activecampaign_deals`
Mirror of AC deals for reporting and local queries.
A row per CRM deal. Source of truth for revenue, margin, conversions, and acquisition channels.

| Column | Type | Description |
|---|---|---|
| `id` | bigint | Deal ID. Part of composite PK with `contact`. |
| `contact` | bigint | FK to `activecampaign_clients.contact`. |
| `title` | varchar | Deal title (usually voyage name + traveler name). |
| `status` | varchar | `'Ouvert'`, `'Gagné'`, `'Perdu'`, `'Supprimé'`. |
| `stage` | varchar | Sales stage name (free-form). |
| `stage_id` | text | AC stage numeric id. |
| `pipeline_id` | smallint | See pipeline logic above. |
| `pipeline_title` | varchar | Human-readable pipeline name (e.g. `'Prospects'`, `'Voyageurs'`). Use `pipeline_id` for filtering; use `pipeline_title` for display. |
| `owner_id` | text | AC owner id (sales rep). |
| `seller` | varchar | Display name of sales rep (e.g. `'Jean Dupont'`). |
| `currency` | text | Usually `'eur'`. |
| `win_probability` | smallint | 0–100. Set by AC. |
| `total_value` | numeric | Total deal value in EUR. |
| `price_per_traveler` | numeric | Base price per traveler. |
| `deposit_price` | numeric | Down-payment amount per traveler. |
| `indiv_room_price` | numeric | Single-room supplement per traveler. |
| `extension_price` | numeric | Optional extension per traveler. |
| `flight_ticket_price_per_traveler` | numeric | Flight cost per traveler. |
| `insurance_price_per_pax` | numeric | Insurance **price** per traveler (AC field 13). `null` = not set. |
| `insurance_commission_per_pax` | numeric | Insurance **commission** per traveler (AC field 47, 30 %). Margin counts it × `nb_traveler`. |
| `insurance_price_per_traveler` | numeric | **OBSOLETE, swapped**: actually holds the commission per traveler (field 47). Use `insurance_commission_per_pax`. |
| `insurance_commission` | numeric | **OBSOLETE, swapped**: actually holds the insurance price per traveler (field 13). Use `insurance_price_per_pax`. |
| `agent_cost` | numeric | Local agent purchase cost. Subtract from total to get true margin. |
| `nb_traveler` | numeric | Total travelers on the deal. |
| `nb_adults`, `nb_children`, `nb_teen`, `nb_under_age` | numeric | Demographic breakdown. |
| `applied_promo_per_traveler` | numeric | Promo applied per traveler. |
| `children_promo`, `promo_earlybird`, `promo_last_minute` | numeric | Promotion amounts. |
| `got_earlybird`, `got_last_minute` | boolean | Whether the promo was actually applied. |
| `promo_code` | varchar | Code used at checkout. |
| `total_paid` | numeric | Amount already paid by the customer. |
| `rest_to_pay` | numeric | Outstanding balance. |
| `rest_to_pay_per_traveler` | numeric | Per-pax outstanding. |
| `margin_per_traveler` | numeric | Margin per traveler. |
| `flight_margin` | numeric | Flight margin **per traveler** (AC 70 « Marge vol par voyageur »). Multiply by `nb_traveler`. |
| `total_margin` | numeric | Total deal margin in EUR. |
| `travel_type` | varchar | `'Voyage de Groupe'`, `'Voyage Individuel'`, etc. |
| `country` | varchar | Destination country (label). |
| `iso` | varchar | ISO country code (e.g. `'PE'`, `'JP'`). |
| `slug` | text | Voyage slug — the logical identifier for a voyage product. Groups all deals for the same trip. |
| `current_step` | text | Funnel step at last update. |
| `is_couple` | boolean | Couple booking flag. |
| `indiv_room` | boolean | Single room requested. |
| `is_cap_exploraction` | boolean | Premium insurance product chosen. |
| `include_flight` | boolean | Flight included in the package. |
| `flight_ticket_bought` | boolean | Operational: tickets purchased? |
| `forced_indiv_room` | boolean | Single room imposed (AC field 81). |
| `named_travelers`, `travelers_with_birthdate` | smallint | Filled « Voyageur 1–15 » fields, and those carrying a DD/MM/YYYY birthdate. |
| `passport_received`, `flight_plan_received`, `diet_received` | boolean | Pre-departure documents (AC fields 110, 109, 111). |
| `travel_book` | text | « Carnet de voyage » (AC field 25, free text). |
| `cancellation_fee` | numeric | Cancellation fee kept, EUR (AC field 114). AC has no « refunded amount » field. |
| `insurance_choice` | varchar | Free-form insurance label. |
| `source` | varchar | Free-form source (legacy). |
| `acquisition_source` | text | Structured acquisition source. Prefer this over `source`. |
| `other_acquisition_source` | text | Free-form fallback when `acquisition_source` is "Autre". |
| `utm` | text | Raw UTM string. |
| `paiement_method` | varchar | Payment method label. |
| `lost_reason` | varchar | Set when `status = 'Perdu'`. |
| `departure_date`, `return_date` | timestamp | Travel dates. |
| `forecasted_closing_date` | timestamp | Sales forecast date. |
| `conversion_date` | timestamp | When the deal moved to pipeline 2 ("Gagné"). **Use for revenue cohorts.** |
| `created_at` | timestamptz | Deal creation time. |
| `mdate` | timestamptz | Last modification time (source CRM). |
| `updated_at` | timestamptz | Mirror-side last-updated timestamp. |

---
### `date_notes`
Internal notes on travel dates (booking management UI).
- `id` uuid PK, `travel_date_id` uuid FK
- `author_email`, `author_name`, `author_picture` text
- `content` text NOT NULL

### `date_activity_log`
Audit log of changes made to travel dates.
- `id` uuid PK, `travel_date_id` uuid FK
- `editor_email`, `editor_name`, `editor_picture` text
- `action` text NOT NULL
- `changes` jsonb

### `date_attachments`
Files attached to travel dates.
- `id` uuid PK, `travel_date_id` uuid FK
- `file_name`, `mime_type`, `storage_path` text
- `file_size` int
- `uploaded_by` text

### Espace Voyageur (`/mon-espace`)
Comptes clients = Supabase Auth de ce projet (code à 6 chiffres ou Google), partagé avec Ulysse. Aucune migration de comptes : à chaque connexion, l'email retrouve les contacts AC et crée les liens. RLS sans policy + droits retirés à anon/authenticated : tout passe par `/api/v1/espace/**` (jeton en `Authorization: Bearer`, vérifié par `espaceAuth.js`).
- `client_account_links` (`user_id`, `ac_contact`) — compte ↔ contact AC, N-N. L'email n'amorce que le premier lien ; ensuite `ac_contact` fait foi.
- `deal_travelers` (`deal_id`, `slot` 1-15) — copie des champs AC « Voyageur N » + ce qu'AC ne porte pas : `email` d'invitation, `user_id` du compte invité, `visible_groupe` (consentement, faux par défaut), `removed_at`, `holder_manuel` (« C'est moi » : place du titulaire choisie à la main, l'emporte sur la reconnaissance par le nom). AC reste la source du nom et de la date de naissance (Chapka les y lit).
- `client_link_codes` — codes hachés pour rattacher une seconde adresse.
- `traveler_profiles` (PK `deal_traveler_id`) — profil d'une place : pièce d'identité (numéro **chiffré** AES-256-GCM par l'application, clé `ESPACE_CHIFFREMENT_KEY`, seuls les 4 derniers caractères en clair), régimes, allergies, contact d'urgence, notes, référence de la copie dans le bucket privé `traveler-files` (purgée 30 jours après le retour).
- `traveler_file_access` — journal des dépôts / lectures / suppressions / purges des copies de pièces.
- `trip_documents` — documents de voyage déposés par l'équipe (Ulysse) : portée **départ** (`travel_date_id` : fiche voyage, carnet) **ou dossier** (`deal_id` : billets, facture), jamais les deux. Naît non publié ; publié par Ulysse une fois le fichier reçu (bucket privé `trip-documents`) ; `disponible_le` l'affiche « Bientôt » jusqu'à cette date ; `reserve_titulaire` le cache aux voyageurs invités (facture par défaut). Suppression = `deleted_at` + fichier effacé.
- `trip_document_views` (`document_id`, `user_id`) — documents ouverts par chaque compte (badge « Nouveau »).
- `trip_document_notifications` (UNIQUE `document_id`, `email`) — journal des annonces aux clients, une ligne par couple (document, adresse) : `envoye`, `redirige` (recette), `echec` (reproposé au clic suivant) ; `ignore` n'est plus écrit. **Publier n'envoie rien** : l'équipe annonce par le bouton « Prévenir les clients… » d'Ulysse (endpoints `annonce`), un email récapitulatif par client. Envoi piloté par **`ESPACE_NOTIFICATIONS`** (absent = coupé, l'envoi répond 409 ; `redirection:<email>` ; `actif`) — jamais déduit de `VERCEL_ENV` : dev partage la base de prod. `trip_documents.notifie_le` n'est posé qu'en mode `actif`, quand plus aucune adresse du document n'est en échec.

### `alma_ids`
Tracks Alma payment IDs to prevent duplicate processing.
- `id` text PK
- `deal_id` bigint — AC deal paid by this Alma payment (set by the Alma webhook since 09/2026; older rows linked by `POST /api/v1/ulysse/alma/rattacher`). The AC note of an Alma payment does not carry the Alma id: this column is the only link.
- `rattachement` text — `introuvable` (404 at Alma live: sandbox test payments stored in the same base) or `sans_deal` (no deal in `custom_data` nor `booked_dates`). Such rows never block Ulysse's Alma reconciliation.

### `portage_porteurs` / `portage_pages`
**Frozen (decision of 02/12/2026, mission E5 postponed)**: like `portage_propositions_dates`, kept as is, nothing new is developed on them nor written to them. Portage dates are tracked with `travel_dates.travel_type_prefix` / `porteur_ids` instead.
Espace porteur (see above). `portage_porteurs`: `porteur_id` (= `ulysse.porteurs.id`), `nom`, `email` sent by Ulysse with the invitation, `invite_le`, `invite_par`, `revoque_le` (access cut). `portage_pages`: `porteur_id`, `statut` (`brouillon` | `soumis` | `publie`), `payload` jsonb (form draft), `revision` (optimistic lock, 409), `sanity_id` (published id, no `drafts.`), `slug`, `soumis_le`, `publie_le`. RLS on, no policy: server only.

### `portage_propositions_dates`
**Frozen** (see above). Dates proposed by a porteur from the Espace porteur. `page_id` (portage_pages), `porteur_id`, `depart`, `retour`, `participants_min`, `participants_max`, `prix_souhaite` (euro cents), `note`, `statut` (`proposee` | `acceptee` | `refusee` | `retiree`), `reponse` (Odysway's message), `travel_date_id` (date created on acceptance), `traite_par`, `traite_le`. RLS on, no policy: server only (Ulysse reads it with its service key).

### `partnership_requests`
Demandes reçues par le formulaire de `/portage` (`POST /api/v1/partenariat/demande`, ex-`/partenariat`, redirigée en 301). Une ligne par envoi, écrite AVANT les appels AC : le lead est gardé même si AC tombe.
- `id` uuid PK, `created_at` timestamptz
- `email` text, `ac_contact` bigint — contact AC (tag `partenaire-inbound`, note avec le projet), `null` si AC a échoué
- `concept`, `destination`, `communaute`, `participants`, `besoin` text — champs du formulaire ; `besoin` qualifie le lead (10 % / 15 %)
- `source_url`, `utm` text
- Le suivi (statut, responsable, note, archivage) vit dans Ulysse, `ulysse.demandes_partenariat` (onglet « Demandes entrantes » de la page Portage) ; une demande signée y devient une fiche `ulysse.porteurs`. odysway-v2 n'y écrit pas.

### `deal_attribution`
Lead attribution, frozen when the deal is created from the site (`POST /ac/deals`, `kickstart`). One row per deal, never rewritten. Join on `deal_attribution.deal_id = activecampaign_deals.id`.
- Source: first-party cookies `ody_ft` (first visit, written once) and `ody_lt` (last non-direct visit), set server-side (13 months) by `POST /api/v1/tracking/touch`, called by `useLeadSource` on landing. Rules in `server/utils/attribution.js`.
- `first_*` / `last_*`: `channel` (`Google Ads`, `Meta Ads`, `Autre payant`, `Email`, `Réseaux sociaux`, `Autre campagne`, `IA`, `SEO`, `Site référent`, `Direct`), `source`, `medium`, `campaign`, `content`, `term`, `landing`, `referrer`, `at`. **`null` channel = unknown (no cookie), not Direct.** Use `first_channel` for acquisition, `last_channel` for the converting touch.
- `fbclid` alone means a Facebook/Instagram link, not an ad: Meta Ads needs `?from-meta` or a paid `utm_medium`.
- `gclid`, `gbraid`, `wbraid`, `fbclid`, `fbc`, `fbp`, `ga_client_id`: identifiers for server-side conversions (Stape).
- `formulaire`: `Tunnel`, `Devis`, `Demande d'infos`, `Inscription alerte`, `RDV`. `variante`: A/B landing.
- `RDV`: a Cal.com booking made on the site. Cal.com creates the deal in AC itself; the row is computed at booking time and written when the deal arrives (`rdv_attribution_attente`, below).
- Deals created elsewhere (AC directly, phone, a Cal.com link outside the site) have no row.
- `client_ip`, `client_user_agent`: visitor's IP and browser at lead time, kept for every lead, re-sent with the server-side `purchase` (which leaves from the payment webhook, without a visitor). Personal data: never replicate them to the dashboard project.
- `consent_ads`: no longer written since 10/2026 (null on new rows). There is no cookie banner: every visitor is treated as consenting, a decision taken on 14/10/2026 knowing the CNIL risk. Server-side conversions (`generate_lead` at deal creation, `purchase` at first Stripe/Alma payment, `server/utils/conversions.js` → Stape `STAPE_SERVER_URL`) are sent for every deal, including deals created outside the site (no row: no ad identifiers). Setup: `docs/tracking-acquisition.md`.

### `rdv_attribution_attente`
Cal.com bookings waiting for their AC deal (`server/utils/attributionRdv.js`, rules in `rattachementRdv.js`). Written by `POST /api/v1/tracking/rdv`, called by `useCalEmbed` on `bookingSuccessful`.
- `email` (lowercase), `booking_uid` unique, `ligne` jsonb — the `deal_attribution` row without `deal_id`, `capture_le`.
- `deal_id`, `rattache_le`, `resultat` (`attribue` | `deja_attribue`): set when matched to the contact's deal in « RDV Calendly Pris » created between 2 h before and 24 h after the booking — at capture if the deal is already mirrored, else by the dealUpdate webhook.
- Unmatched rows are deleted after 30 days. Personal data: never replicate to the dashboard project.

### `stripe_processed_events`
Idempotency guard for Stripe webhook events.
- `id` text PK — Stripe event ID

### `webhooks`
Raw webhook payload log.
- `id` bigint PK
- `json` json

### `deals_duplicate`
Archive/backup table — same schema as `activecampaign_deals`. Not used in active flows.

## Dev Commands

```bash
npm run dev       # Start dev server (port 3000)
npm run build     # Production build
npm run lint      # ESLint check
```

## Sensitive Files

- `server/utils/supabase.js` -- Contains hardcoded service_role key (known issue)
- `server/utils/activecampaign.js` -- `customFieldsMapDeal` maps numeric AC field IDs; changing IDs breaks CRM sync
- `app/plugins/vuetify.js` -- Theme config shared across entire UI; changes affect all pages
- `.env` -- Never commit; contains all service keys (Stripe, Supabase, AC, Brevo, Chapka, Algolia, Sanity, Google OAuth, Slack webhooks)

## Agents

Specialized agents are available in `.claude/agents/`:
- `frontend` -- Nuxt/Vue/Vuetify frontend specialist (scoped to `app/`)
- `backend` -- Nitro API / Supabase / integrations specialist (scoped to `server/`)
- `security` -- Security auditing and best practices
- `uiux` -- UI/UX design, accessibility, conversion optimization
- `verifier` -- QA verification and testing
