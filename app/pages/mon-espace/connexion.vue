<template>
  <div>
    <!-- Un seul élément racine : un v-defaults-provider seul n'en rend pas, ce qui casse les transitions de page.
         Ce commentaire reste DANS la div : avant elle, il compterait comme second nœud racine en dev. -->
    <v-defaults-provider :defaults="{ VBtn: { class: 'text-none' } }">
      <v-container class="py-6 py-md-12 connexion">
        <v-card
          class="connexion-carte mx-auto overflow-hidden"
          rounded="xl"
        >
          <v-row no-gutters>
            <!-- Visuel : desktop seulement, le formulaire passe d'abord sur mobile. -->
            <v-col
              md="6"
              class="d-none d-md-flex connexion-visuel"
            >
              <NuxtImg
                src="/images/montagne.jpg"
                alt=""
                width="720"
                sizes="md:50vw lg:540px"
                format="webp"
                quality="75"
                class="connexion-visuel-image"
              />
              <div class="connexion-visuel-texte">
                <div class="text-overline font-weight-bold connexion-visuel-sur-titre">
                  Espace Voyageur
                </div>
                <p class="connexion-visuel-titre">
                  Votre voyage, de la réservation au retour.
                </p>
                <ul class="connexion-avantages">
                  <li
                    v-for="a in avantages"
                    :key="a.texte"
                  >
                    <span class="connexion-avantage-icone">
                      <v-icon
                        size="20"
                        :icon="a.icon"
                      />
                    </span>
                    <span>{{ a.texte }}</span>
                  </li>
                </ul>
              </div>
            </v-col>

            <v-col
              cols="12"
              md="6"
              class="connexion-formulaire pa-6 pa-sm-10 pa-md-12"
            >
              <div class="text-overline text-secondary font-weight-bold mb-1">
                Espace Voyageur
              </div>

              <template v-if="indisponible">
                <h1 class="connexion-titre mb-2">
                  Espace voyageur momentanément indisponible
                </h1>
                <p class="text-body-2 text-primary-light-2 mb-6">
                  Nous ne pouvons pas vous connecter pour le moment. Réessayez un peu plus tard ; pour toute question sur votre voyage, notre équipe reste joignable.
                </p>
                <v-btn
                  to="/contact"
                  color="secondary"
                  rounded="pill"
                  block
                  size="large"
                >
                  Nous contacter
                </v-btn>
              </template>

              <template v-else>
                <h1 class="connexion-titre mb-2">
                  {{ etape === 'code' ? 'Saisissez votre code' : 'Accédez à vos voyages' }}
                </h1>
                <p class="text-body-2 text-primary-light-2 mb-6">
                  <template v-if="etape === 'code'">
                    Nous venons d'envoyer un code à 6 chiffres à <b class="text-primary">{{ email }}</b>. Il est valable quelques minutes.
                  </template>
                  <template v-else-if="mode === 'motDePasse'">
                    Connectez-vous avec le mot de passe défini dans votre espace.
                  </template>
                  <template v-else>
                    Pas de compte à créer : utilisez l'adresse email de votre réservation, nous vous envoyons un code.
                  </template>
                </p>

                <!-- Choix du mode : deux boutons identiques dans une même pastille. -->
                <div
                  v-if="etape === 'email'"
                  class="connexion-modes mb-6"
                  role="group"
                  aria-label="Mode de connexion"
                >
                  <button
                    v-for="m in modes"
                    :key="m.valeur"
                    type="button"
                    class="connexion-mode"
                    :class="{ 'connexion-mode-actif': mode === m.valeur }"
                    :aria-pressed="mode === m.valeur"
                    @click="mode = m.valeur"
                  >
                    <v-icon
                      size="18"
                      :icon="m.icon"
                    />
                    {{ m.label }}
                  </button>
                </div>

                <v-alert
                  v-if="compteSupprime"
                  type="success"
                  variant="tonal"
                  density="compact"
                  rounded="lg"
                  class="mb-4"
                >
                  Votre compte est supprimé, ainsi que votre profil voyageur. Vos réservations, paiements et factures restent chez Odysway, comme la loi nous y oblige.
                </v-alert>

                <v-alert
                  v-if="erreur"
                  type="error"
                  variant="tonal"
                  density="compact"
                  rounded="lg"
                  class="mb-4"
                >
                  {{ erreur }}
                </v-alert>

                <v-form
                  v-if="etape === 'email' && mode === 'code'"
                  @submit.prevent="demanderCode"
                >
                  <v-text-field
                    v-model="email"
                    label="Adresse email"
                    type="email"
                    autocomplete="email"
                    :prepend-inner-icon="mdiEmailOutline"
                    :rules="[v => emailValide(v) || 'Adresse email invalide']"
                    validate-on="blur"
                    autofocus
                  />
                  <v-btn
                    type="submit"
                    color="secondary"
                    rounded="pill"
                    block
                    size="large"
                    class="mt-2"
                    :loading="envoi"
                    :disabled="!emailValide(email)"
                  >
                    Recevoir mon code
                  </v-btn>
                </v-form>

                <v-form
                  v-else-if="etape === 'email'"
                  @submit.prevent="seConnecterMotDePasse"
                >
                  <v-text-field
                    v-model="email"
                    label="Adresse email"
                    type="email"
                    autocomplete="username"
                    :prepend-inner-icon="mdiEmailOutline"
                    :rules="[v => emailValide(v) || 'Adresse email invalide']"
                    validate-on="blur"
                    autofocus
                  />
                  <v-text-field
                    v-model="motDePasse"
                    label="Mot de passe"
                    :type="voirMotDePasse ? 'text' : 'password'"
                    autocomplete="current-password"
                    :prepend-inner-icon="mdiLockOutline"
                    :append-inner-icon="voirMotDePasse ? mdiEyeOff : mdiEye"
                    @click:append-inner="voirMotDePasse = !voirMotDePasse"
                  />
                  <v-btn
                    type="submit"
                    color="secondary"
                    rounded="pill"
                    block
                    size="large"
                    class="mt-2"
                    :loading="envoi"
                    :disabled="!emailValide(email) || !motDePasse"
                  >
                    Me connecter
                  </v-btn>
                  <div class="text-center mt-3">
                    <v-btn
                      variant="text"
                      size="small"
                      rounded="pill"
                      @click="motDePasseOublie"
                    >
                      Mot de passe oublié ? Recevoir un code
                    </v-btn>
                  </div>
                </v-form>

                <v-form
                  v-else
                  @submit.prevent="verifier"
                >
                  <!-- Pendant la vérification, le code reste visible sous un voile : on voit ce qui est traité. -->
                  <div
                    class="connexion-otp"
                    :aria-busy="!!verification"
                  >
                    <v-otp-input
                      ref="champCode"
                      v-model="code"
                      length="6"
                      type="number"
                      max-width="400"
                      height="64"
                      variant="outlined"
                      autofocus
                      :disabled="!!verification"
                      @finish="verifier"
                    />
                    <v-fade-transition>
                      <div
                        v-if="verification"
                        class="connexion-otp-voile"
                        role="status"
                        aria-live="polite"
                      >
                        <v-icon
                          v-if="verification === 'ok'"
                          color="green"
                          size="32"
                          :icon="mdiCheckCircle"
                        />
                        <v-progress-circular
                          v-else
                          indeterminate
                          color="secondary"
                          size="30"
                          width="3"
                        />
                        <span class="text-body-2 font-weight-medium">
                          {{ verification === 'ok' ? 'Code validé, ouverture de votre espace…' : 'Vérification du code…' }}
                        </span>
                      </div>
                    </v-fade-transition>
                  </div>
                  <v-btn
                    type="submit"
                    color="secondary"
                    rounded="pill"
                    block
                    size="large"
                    class="mt-4"
                    :disabled="code.length !== 6 || !!verification"
                  >
                    Me connecter
                  </v-btn>
                  <div class="d-flex justify-space-between flex-wrap ga-2 mt-4">
                    <v-btn
                      variant="text"
                      size="small"
                      rounded="pill"
                      :prepend-icon="mdiArrowLeft"
                      :disabled="!!verification"
                      @click="changerEmail"
                    >
                      Changer d'adresse
                    </v-btn>
                    <v-btn
                      variant="text"
                      size="small"
                      rounded="pill"
                      :loading="envoi"
                      :disabled="attente > 0 || !!verification"
                      @click="demanderCode"
                    >
                      {{ attente > 0 ? `Renvoyer (${attente} s)` : 'Renvoyer le code' }}
                    </v-btn>
                  </div>
                </v-form>

                <template v-if="etape === 'email' && avecGoogle">
                  <div class="d-flex align-center ga-3 my-6 text-caption text-primary-light-2">
                    <v-divider />ou<v-divider />
                  </div>
                  <v-btn
                    variant="outlined"
                    rounded="pill"
                    block
                    size="large"
                    class="connexion-google"
                    :prepend-icon="mdiGoogle"
                    :loading="envoiGoogle"
                    @click="google"
                  >
                    Continuer avec Google
                  </v-btn>
                </template>

                <div class="connexion-astuce mt-8">
                  <v-icon
                    size="18"
                    class="flex-shrink-0"
                    :icon="mdiInformationOutline"
                  />
                  <span>Vous avez réservé avec plusieurs adresses ? Connectez-vous avec l'une d'elles, vous pourrez rattacher les autres depuis votre espace.</span>
                </div>
              </template>
            </v-col>
          </v-row>
        </v-card>
      </v-container>
    </v-defaults-provider>
  </div>
</template>

<script setup>
import { mdiArrowLeft, mdiCheckCircle, mdiCreditCardCheckOutline, mdiEmailFastOutline, mdiEmailOutline, mdiEye, mdiEyeOff, mdiFileDocumentMultipleOutline, mdiGoogle, mdiInformationOutline, mdiLockOutline, mdiPassportBiometric } from '@mdi/js'

definePageMeta({ layout: 'no-footer' })
useSeoMeta({ title: 'Connexion — Espace Voyageur', robots: 'noindex, nofollow' })

const route = useRoute()
const { init, session, indisponible, envoyerCode, verifierCode, connexionMotDePasse, googleDisponible, connexionGoogle, reprendreSuiteGoogle } = useEspace()

// Dernier mode choisi sur cet appareil : confort seulement.
const CLE_MODE = 'odysway-espace-mode'
const lireMode = () => {
  try {
    return localStorage.getItem(CLE_MODE) === 'motDePasse' ? 'motDePasse' : 'code'
  }
  catch {
    return 'code'
  }
}

const modes = [
  { valeur: 'code', label: 'Recevoir un code', icon: mdiEmailFastOutline },
  { valeur: 'motDePasse', label: 'Mot de passe', icon: mdiLockOutline },
]
const avantages = [
  { texte: 'Suivez vos paiements et réglez votre solde', icon: mdiCreditCardCheckOutline },
  { texte: 'Retrouvez vos documents de voyage', icon: mdiFileDocumentMultipleOutline },
  { texte: 'Complétez les informations de chaque voyageur', icon: mdiPassportBiometric },
]

const mode = ref('code')
const etape = ref('email')
const email = ref('')
const motDePasse = ref('')
const voirMotDePasse = ref(false)
const code = ref('')
const erreur = ref(null)
const envoi = ref(false)
// Saisie du code : 'encours' pendant la vérification, 'ok' jusqu'à l'arrivée
// dans l'espace (dont la page met un instant à se charger).
const verification = ref(null)
const champCode = ref(null)
const envoiGoogle = ref(false)
// Calculé au montage (window) : sur une adresse que Supabase ne connaît pas,
// Google renverrait sur Ulysse, le bouton n'est donc pas proposé.
const avecGoogle = ref(false)
const attente = ref(0)
let minuteur = null

const emailValide = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || '').trim())

// Seule une page de l'espace peut servir de destination : pas de redirection
// ouverte vers un autre site.
const destinationSure = (valeur) => {
  const s = String(valeur || '')
  return s.startsWith('/mon-espace') && !s.startsWith('//') ? s : '/mon-espace'
}
const suite = ref(destinationSure(route.query.suite))
// Retour de la page Sécurité après la suppression du compte.
const compteSupprime = route.query.compte === 'supprime'

watch(mode, (m) => {
  erreur.value = null
  try {
    localStorage.setItem(CLE_MODE, m)
  }
  catch {
    // stockage indisponible : le mode par défaut reviendra
  }
})

const lancerAttente = () => {
  attente.value = 60
  clearInterval(minuteur)
  minuteur = setInterval(() => {
    attente.value -= 1
    if (attente.value <= 0) clearInterval(minuteur)
  }, 1000)
}

const demanderCode = async () => {
  if (!emailValide(email.value)) return
  erreur.value = null
  envoi.value = true
  try {
    await envoyerCode(email.value)
    etape.value = 'code'
    code.value = ''
    lancerAttente()
  }
  catch (err) {
    erreur.value = messageErreurAuth(err)
  }
  finally {
    envoi.value = false
  }
}

const verifier = async () => {
  if (code.value.length !== 6 || verification.value) return
  erreur.value = null
  verification.value = 'encours'
  try {
    await verifierCode(email.value, code.value)
    verification.value = 'ok'
    await navigateTo(suite.value, { replace: true })
  }
  catch (err) {
    erreur.value = messageErreurAuth(err)
    code.value = ''
    verification.value = null
    // Le champ réactivé reprend le focus : on retape le code sans cliquer.
    await nextTick()
    champCode.value?.focus()
  }
}

const seConnecterMotDePasse = async () => {
  if (!emailValide(email.value) || !motDePasse.value || envoi.value) return
  erreur.value = null
  envoi.value = true
  try {
    await connexionMotDePasse(email.value, motDePasse.value)
    await navigateTo(suite.value, { replace: true })
  }
  catch (err) {
    // Un seul message, que l'email existe ou non.
    erreur.value = messageErreurAuth(err)
    motDePasse.value = ''
  }
  finally {
    envoi.value = false
  }
}

// Pas de réinitialisation à part : on se connecte par code, puis on redéfinit
// son mot de passe dans l'espace (la connexion est alors récente).
const motDePasseOublie = async () => {
  mode.value = 'code'
  await demanderCode()
}

const google = async () => {
  erreur.value = null
  envoiGoogle.value = true
  try {
    await connexionGoogle(suite.value)
  }
  catch (err) {
    erreur.value = messageErreurAuth(err)
    envoiGoogle.value = false
  }
}

const changerEmail = () => {
  etape.value = 'email'
  code.value = ''
  erreur.value = null
}

// Retour de Google ou d'un lien email : supabase-js échange le code de l'URL à
// l'initialisation, la session arrive par onAuthStateChange.
watch(session, (s) => {
  if (s) navigateTo(suite.value, { replace: true })
})

onMounted(async () => {
  mode.value = lireMode()
  avecGoogle.value = googleDisponible()
  // Retour de Google : la destination n'est pas dans l'URL (voir useEspace).
  const suiteGoogle = reprendreSuiteGoogle()
  if (suiteGoogle && !route.query.suite) suite.value = destinationSure(suiteGoogle)
  await init()
  if (session.value) return navigateTo(suite.value, { replace: true })
  // Refus de Google (`error_description`) ou code impossible à échanger (lien
  // ouvert dans un autre navigateur, retour déjà consommé) : on le dit, au
  // lieu de réafficher le formulaire comme si de rien n'était.
  if (route.query.error_description || route.query.code) {
    erreur.value = 'La connexion n\'a pas abouti. Réessayez ou recevez un code par email.'
    navigateTo({ query: { suite: route.query.suite } }, { replace: true })
  }
})

onBeforeUnmount(() => clearInterval(minuteur))
</script>

<style scoped>
.connexion-carte {
  max-width: 1000px;
}
@media (max-width: 959px) {
  .connexion-carte {
    max-width: 480px;
  }
}

/* Visuel */
.connexion-visuel {
  position: relative;
  min-height: 600px;
  overflow: hidden;
  color: white;
}
.connexion-visuel-image {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: 45% center;
}
.connexion-visuel::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, rgba(43, 76, 82, 0) 30%, rgba(43, 76, 82, 0.55) 60%, rgba(43, 76, 82, 0.92) 100%);
}
.connexion-visuel-texte {
  position: relative;
  z-index: 1;
  margin-top: auto;
  padding: 40px;
}
.connexion-visuel-sur-titre {
  color: #FBF0EC;
  opacity: 0.9;
}
.connexion-visuel-titre {
  font-size: 1.75rem;
  line-height: 1.25;
  font-weight: 700;
  margin: 4px 0 20px;
}
.connexion-avantages {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.connexion-avantages li {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 0.95rem;
}
.connexion-avantage-icone {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.16);
}

/* Formulaire */
.connexion-formulaire {
  display: flex;
  flex-direction: column;
  justify-content: center;
}
.connexion-titre {
  font-size: 1.6rem;
  line-height: 1.25;
  font-weight: 700;
}

/* Sélecteur de mode : deux boutons de même forme, espacés, dans une pastille. */
.connexion-modes {
  display: flex;
  gap: 6px;
  padding: 5px;
  border-radius: 999px;
  background: rgb(var(--v-theme-surface-panel));
}
.connexion-mode {
  flex: 1 1 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 42px;
  padding: 0 14px;
  border-radius: 999px;
  white-space: nowrap;
  font-size: 0.9rem;
  font-weight: 500;
  color: rgb(var(--v-theme-primary));
  opacity: 0.75;
  transition: background-color 0.2s ease, box-shadow 0.2s ease, opacity 0.2s ease;
}
@media (max-width: 440px) {
  .connexion-mode {
    padding: 0 8px;
    font-size: 0.85rem;
  }
  .connexion-mode .v-icon {
    display: none;
  }
}
.connexion-mode:hover {
  opacity: 1;
}
.connexion-mode:focus-visible {
  outline: 2px solid rgb(var(--v-theme-secondary));
  outline-offset: 2px;
}
.connexion-mode-actif {
  opacity: 1;
  font-weight: 700;
  background: white;
  box-shadow: 0 2px 8px rgba(43, 76, 82, 0.14);
}

/* Code : voile pendant la vérification */
.connexion-otp {
  position: relative;
}
.connexion-otp :deep(.v-otp-input) {
  padding: 0;
}
.connexion-otp-voile {
  position: absolute;
  inset: 0;
  z-index: 2;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.86);
  backdrop-filter: blur(2px);
  color: rgb(var(--v-theme-primary));
}

.connexion-google {
  border-color: rgba(43, 76, 82, 0.25);
}

.connexion-astuce {
  display: flex;
  gap: 10px;
  padding: 12px 14px;
  border-radius: 12px;
  background: rgb(var(--v-theme-cream));
  font-size: 0.8rem;
  line-height: 1.45;
  color: rgba(43, 76, 82, 0.75);
}
</style>
