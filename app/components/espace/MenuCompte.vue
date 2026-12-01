<template>
  <!-- Pas connecté : un simple lien vers la connexion. -->
  <v-btn
    v-if="!connecte"
    to="/mon-espace/connexion"
    :active="false"
    v-bind="{ ...$attrs, ...(compact ? boutonIcone : boutonTexte) }"
    :class="[transparent ? 'menu-compte-transparent' : '', compact ? '' : 'text-caption text-md-body-1 font-weight-medium text-none']"
    aria-label="Se connecter à mon espace voyageur"
  >
    <v-icon v-if="compact">
      {{ mdiAccountCircleOutline }}
    </v-icon>
    <template v-else>
      <v-icon
        start
        :icon="mdiAccountCircleOutline"
      />
      Mon espace
    </template>
  </v-btn>

  <v-menu
    v-else
    v-model="ouvert"
    location="bottom end"
    :offset="10"
    max-width="calc(100vw - 24px)"
  >
    <template #activator="{ props: activateur }">
      <v-btn
        v-bind="{ ...$attrs, ...activateur, ...(compact ? boutonIcone : boutonTexte) }"
        :class="[transparent ? 'menu-compte-transparent' : '', compact ? '' : 'text-caption text-md-body-1 font-weight-medium text-none menu-compte-bouton']"
        aria-label="Mon espace voyageur : ouvrir le menu du compte"
      >
        <v-avatar
          :size="compact ? 32 : 30"
          color="secondary"
          class="menu-compte-avatar font-weight-bold"
        >
          {{ initiales }}
        </v-avatar>
        <template v-if="!compact">
          <span class="ml-2">{{ prenom ? prenom : 'Mon espace' }}</span>
          <v-icon
            size="18"
            class="ml-1 menu-compte-chevron"
            :class="{ 'menu-compte-chevron-ouvert': ouvert }"
            :icon="mdiChevronDown"
          />
        </template>
      </v-btn>
    </template>

    <v-card
      class="menu-compte-carte pa-2"
      rounded="xl"
      elevation="8"
    >
      <div class="d-flex align-center ga-3 px-3 pt-3 pb-4">
        <v-avatar
          size="44"
          color="secondary"
          class="font-weight-bold flex-shrink-0"
        >
          {{ initiales }}
        </v-avatar>
        <div class="menu-compte-identite">
          <div class="text-body-1 font-weight-bold text-truncate">
            {{ nomComplet || 'Mon espace voyageur' }}
          </div>
          <div class="text-caption text-primary-light-2 text-truncate">
            {{ email }}
          </div>
        </div>
      </div>
      <v-divider class="mx-2 mb-2" />
      <v-list
        nav
        density="compact"
        class="pa-0"
        aria-label="Mon espace voyageur"
      >
        <v-list-item
          v-for="item in liens"
          :key="item.to"
          :to="item.to"
          :prepend-icon="item.icon"
          :active="lienEspaceActif(item, route.path)"
          color="primary"
          rounded="lg"
          :title="item.label"
        >
          <template
            v-if="item.to === '/mon-espace/voyages' && aRegler"
            #append
          >
            <v-badge
              :content="aRegler"
              color="secondary"
              inline
            />
          </template>
        </v-list-item>
        <v-divider class="my-2" />
        <v-list-item
          :prepend-icon="mdiLogout"
          rounded="lg"
          base-color="secondary"
          title="Se déconnecter"
          :disabled="sortie"
          @click.stop="seDeconnecter"
        >
          <template
            v-if="sortie"
            #append
          >
            <v-progress-circular
              indeterminate
              size="16"
              width="2"
              color="secondary"
            />
          </template>
        </v-list-item>
      </v-list>
    </v-card>
  </v-menu>
</template>

<script setup>
import { mdiAccountCircleOutline, mdiChevronDown, mdiLogout } from '@mdi/js'

// Accès à l'Espace Voyageur dans le header. Connecté : avatar aux initiales et
// menu du compte ; sinon, lien vers la connexion. `compact` : bouton rond seul
// (header mobile). Les classes du parent vont au bouton, pas au menu.
defineOptions({ inheritAttrs: false })

const { transparent, compact } = defineProps({
  transparent: { type: Boolean, default: false },
  compact: { type: Boolean, default: false },
})

const route = useRoute()
const { connecte, email, prenom, nomComplet, initiales, moi, detecter, deconnecter } = useEspaceCompte()

const ouvert = ref(false)
const sortie = ref(false)

const liens = LIENS_ESPACE.filter(l => l.menu !== false)
// Dossiers déjà chargés (pages de l'espace) : même pastille que la colonne.
const aRegler = computed(() => dossiersARegler(moi.value))

const couleur = computed(() => (transparent ? 'white' : 'primary'))
const boutonIcone = computed(() => ({ icon: true, variant: 'text', width: 44, height: 44, color: couleur.value }))
const boutonTexte = computed(() => ({ height: 45, rounded: 'pill', variant: 'text', color: couleur.value }))

const seDeconnecter = async () => {
  sortie.value = true
  try {
    await deconnecter()
    ouvert.value = false
  }
  catch (err) {
    console.error('[espace] déconnexion impossible :', err)
  }
  finally {
    sortie.value = false
  }
}

onMounted(detecter)
</script>

<style scoped>
.menu-compte-carte {
  width: 300px;
  max-width: 100%;
}
.menu-compte-identite {
  min-width: 0;
}
.menu-compte-bouton {
  padding-left: 8px !important;
  padding-right: 12px !important;
}
.menu-compte-avatar {
  font-size: 0.8rem;
  letter-spacing: 0.02em;
}
.menu-compte-transparent .menu-compte-avatar {
  box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.7);
}
.menu-compte-transparent {
  text-shadow: 2px 2px 4px rgba(0, 0, 0, .2);
}
.menu-compte-chevron {
  transition: transform 0.2s ease;
}
.menu-compte-chevron-ouvert {
  transform: rotate(180deg);
}
</style>
