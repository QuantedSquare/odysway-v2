import { defineField, defineType } from 'sanity'
import {orderRankField, orderRankOrdering} from '@sanity/orderable-document-list'
import BmsLink from './components/BmsLink'
import { rdvBlockField } from './objects/rdvVariantFields'

const richTextBlock = {
  type: 'block',
  title: 'Bloc de texte',
  styles: [
    { title: 'Normal', value: 'normal' },
    { title: 'H2', value: 'h2' },
    { title: 'H3', value: 'h3' },
    { title: 'H4', value: 'h4' },
    { title: 'Citation', value: 'blockquote' },
  ],
  marks: {
    decorators: [
      { title: 'Gras', value: 'strong' },
      { title: 'Italique', value: 'em' },
      { title: 'Souligné', value: 'underline' },
      { title: 'Barré', value: 'strike-through' },
    ],
    annotations: [
      {
        name: 'link',
        type: 'object',
        title: 'Lien',
        fields: [
          {
            name: 'href',
            type: 'url',
            title: 'URL',
            validation: (rule: any) =>
              rule.uri({
                scheme: ['http', 'https', 'mailto', 'tel'],
              }),
          },
        ],
      },
    ],
  },
  lists: [
    { title: 'Puces', value: 'bullet' },
    { title: 'Numéroté', value: 'number' },
  ],
}

export const voyageType = defineType({
  name: 'voyage',
  title: 'Voyage',
  type: 'document',
  orderings: [orderRankOrdering],
  groups: [
    { name: 'requiredBMS', title: 'Champs requis pour une Date' },
    { name: 'requiredTravelPage', title: 'Champs requis pour afficher la page Voyage' },
    { name: 'basic', title: 'Informations de Base' },
    { name: 'photoGallery', title: 'Galerie de Photos' },
    { name: 'voyageDescription', title: 'Description du voyage' },
    { name: 'badges', title: 'Badges' },
    { name: 'availability', title: 'Disponibilités par Mois' },
    { name: 'perfectPeriods', title: 'Périodes Idéales' },
    { name: 'pricing', title: 'Informations sur le prix' },
    { name: 'accompanists', title: 'Accompagnants' },
    { name: 'programme', title: 'Programme' },
    { name: 'housing', title: 'Hébergement' },
    { name: 'faq', title: 'FAQ' },
    { name: 'rdv_ab_test', title: 'Test A/B rendez-vous' },
    { name: 'seo', title: 'SEO' },
    { name: 'espaceVoyageur', title: 'Espace Voyageur' },
  ],
  fields: [
    orderRankField({type: 'voyage'}),
    // LEGACY #
    defineField({
      name: 'bmsLink',
      type: 'url',
      hidden: ({ document }) => {
        const doc = document as any
        return !doc?._id || doc._id.startsWith('drafts.') || !doc?.slug?.current
      },
      readOnly: true,
      components: { input: BmsLink } as any,
      group: ['requiredBMS', 'basic'],
      title: 'Lien BMS',
    }),
    defineField({
      name: 'title',
      type: 'string',
      validation: (r) => r.required().min(1),
      group: ['requiredBMS', 'basic'],
      title: 'Titre du voyage',
    }),
    defineField({
      name: 'slug',
      type: 'slug',
      options: { source: 'title' },
      validation: (r) => r.required(),
      group: ['requiredBMS', 'basic'],
      title: 'Slug du voyage',
    }),
    defineField({
      name: 'bmsReference',
      type: 'string',
      validation: (r) => r.required().min(1),
      group: ['requiredBMS', 'basic'],
      title: 'Référence BMS (Par ex : AS-NEP-1 pour le Népal Trek chez l\'habitant)',
    }),
    defineField({
      name: 'destinations',
      title: 'Destinations',
      type: 'array',
      of: [{
        type: 'reference',
        to: [{ type: 'destination' }],
        options: {
          aiAssist: {
            embeddingsIndex: 'all-document-index'
          }
        }
      }],
      validation: (r) => r.required().min(1),
      group: ['basic', 'requiredBMS'],
    }),
    defineField({
      name: 'availabilityTypes',
      type: 'array',
      title: 'Types de disponibilité',
      description: 'Sélectionnez les types de voyage disponibles',
      of: [{ type: 'string' }],
      options: {
        list: [
          { title: 'Voyage en groupe', value: 'groupe' },
          { title: 'Voyage en privatisation', value: 'privatisation' },
          { title: 'Voyage sur-mesure', value: 'custom' },
        ],
        layout: 'grid',
      },
      validation: (r) => r.required().min(1),
      group: ['requiredBMS', 'basic'],
    }),
    // Portage : un accompagnateur externe (prof de yoga, photographe…) vend son
    // séjour à sa communauté, Odysway le porte. Le voyage reste « sur-mesure »
    // seul, ce qui le tient déjà hors des listings, de la recherche et du sitemap.
    // Le drapeau change la page (/portage/<slug>, dates réservables) et la
    // pipeline AC des inscrits (7 « Partenaires »).
    defineField({
      name: 'portage',
      type: 'boolean',
      title: 'Voyage en portage',
      description:
        'Séjour d\'un accompagnateur externe porté par Odysway. Sa page vit sur odysway.com/portage/<slug> '
        + '(dates réservables en ligne) et ses inscrits arrivent dans la pipeline AC « Partenaires ».',
      initialValue: false,
      hidden: ({ document }) => {
        const types = (document as any)?.availabilityTypes
        return !(Array.isArray(types) && types.length === 1 && types[0] === 'custom')
      },
      group: ['requiredTravelPage', 'basic'],
    }),
    defineField({
      name: 'customPagePublished',
      type: 'boolean',
      title: 'Publier la page de vente sur-mesure',
      description:
        'Rend la page accessible sur odysway.com/sur-mesure/<slug> (odysway.com/portage/<slug> pour un voyage en portage), '
        + 'uniquement via le lien : elle n\'apparaît dans aucun listing, ni la recherche, ni le sitemap, et n\'est pas indexée par Google.',
      initialValue: false,
      // Only relevant for "sur-mesure only" voyages: groupe/privatisation voyages already have their public page.
      hidden: ({ document }) => {
        const types = (document as any)?.availabilityTypes
        return !(Array.isArray(types) && types.length === 1 && types[0] === 'custom')
      },
      group: ['requiredTravelPage', 'basic'],
    }),
    // LEGACY #
    defineField({
      name: 'groupeAvailable',
      type: 'boolean',
      group: 'basic',
      title: 'Voyage disponible en groupe (Legacy)',
      description: 'Ancien champ - À migrer vers availabilityTypes',
      hidden: true,
      initialValue: false,
    }),
    // LEGACY #
    defineField({
      name: 'privatisationAvailable',
      type: 'boolean',
      group: 'basic',
      title: 'Voyage disponible en privatisation (Legacy)',
      description: 'Ancien champ - À migrer vers availabilityTypes',
      hidden: true,
      initialValue: false,
    }),
    // LEGACY #
    defineField({
      name: 'customAvailable',
      type: 'boolean',
      group: 'basic',
      title: 'Voyage disponible en sur-mesure (Legacy)',
      description: 'Ancien champ - À migrer vers availabilityTypes',
      hidden: true,
      initialValue: false,
    }),
    defineField({
      name: 'difficultyLevel',
      type: 'reference',
      to: [{ type: 'difficultyLevel' }],
      options: {
        aiAssist: {
          embeddingsIndex: 'all-document-index'
        }
      },
      title: 'Niveau de difficulté',
      group: 'basic',
    }),
    // LEGACY #
    defineField({
      name: 'level',
      type: 'string',
      group: 'basic',
      title: 'Niveau de difficulté (Legacy)',
      description: 'Ancien champ - À migrer vers difficultyLevel',
      hidden: true,
    }),
    defineField({ name: 'duration', type: 'number', group: 'basic', title: 'Durée du voyage'}),
    // LEGACY #
    defineField({ name: 'nights', type: 'number', group: 'basic', title: 'Nombre de nuits', hidden: true }),
    // LEGACY #
    defineField({
      name: 'includeFlight',
      type: 'boolean',
      group: 'basic',
      title: 'Voyage inclut un vol',
      hidden: true,
    }),
    defineField({ name: 'rating', type: 'number', group: 'basic', title: 'Note moyenne' }),
    defineField({
      name: 'comments',
      type: 'number',
      group: 'basic',
      title: 'Nombre de commentaires',
    }),
    defineField({
      name: 'image',
      type: 'image',
      options: {
        hotspot: true,
        aiAssist: {
          imageDescriptionField: 'alt',
        },
      },
      group: 'basic',
      fields: [{ name: 'alt', type: 'string' } as any],
      title: 'Image principale',
      description: 'Ratio 16:9 (1920x1080 px)',
    }),
    defineField({
      name: 'imageCard',
      type: 'image',
      options: {
        hotspot: true,
        aiAssist: {
          imageDescriptionField: 'alt',
        },
      },
      group: 'basic',
      fields: [{ name: 'alt', type: 'string' } as any],
      title: 'Image carte voyage',
      description: 'Image affichée sur les cartes voyage (ratio 16:9, 640x360 px). Par défaut = image principale.',
    }),
    defineField({
      name: 'imageSecondary',
      type: 'image',
      options: {
        hotspot: true,
        aiAssist: {
          imageDescriptionField: 'alt',
        },
      },
      group: 'basic',
      fields: [{ name: 'alt', type: 'string' } as any],
      title: 'Image secondaire',
      description: 'Ratio 16:9 (1920x1080 px)'
    }),

    defineField({
      name: 'experienceType',
      title: 'Experiences',
      type: 'reference',
      to: [{ type: 'experience' }],
      options: {
        aiAssist: {
          embeddingsIndex: 'all-document-index'
        }
      },
      group: 'basic',
    }),
    defineField({
      name: 'categories',
      type: 'array',
      of: [{
        type: 'reference', to: [{ type: 'category' }], options: {
          aiAssist: {
            embeddingsIndex: 'all-document-index'
          }
        }
      }],
      group: 'basic',
    }),
    defineField({
      name: 'monthlyAvailability',
      type: 'array',
      title: 'Disponibilités par mois',
      of: [{ type: 'string' }],
      options: {
        list: [
          { title: 'Toutes périodes', value: 'toutePeriodes' },
          { title: 'Janvier', value: 'janvier' },
          { title: 'Février', value: 'fevrier' },
          { title: 'Mars', value: 'mars' },
          { title: 'Avril', value: 'avril' },
          { title: 'Mai', value: 'mai' },
          { title: 'Juin', value: 'juin' },
          { title: 'Juillet', value: 'juillet' },
          { title: 'Août', value: 'aout' },
          { title: 'Septembre', value: 'septembre' },
          { title: 'Octobre', value: 'octobre' },
          { title: 'Novembre', value: 'novembre' },
          { title: 'Décembre', value: 'decembre' },
        ],
        layout: 'grid',
      },
      group: 'availability',
    }),
    defineField({
      name: 'authorNote',
      type: 'object',
      title: "Note de l'auteur",
      group: 'voyageDescription',
      fields: [
        { name: 'text', type: 'array', of: [richTextBlock] },
        {
          name: 'author', type: 'reference', to: [{ type: 'teamMember' }], options: {
            aiAssist: {
              embeddingsIndex: 'all-document-index'
            }
          }
        },
        { name: 'affixeAuthor', type: 'string' },
      ],
    }),
    rdvBlockField,
    defineField({
      name: 'experiencesBlock',
      type: 'array',
      of: [richTextBlock],
      group: 'voyageDescription',
      title: 'Plus du voyage',
    }),
    defineField({
      name: 'description',
      type: 'text',
      group: 'voyageDescription',
      title: 'Description du voyage',
    }),
    // LEGACY #
    defineField({
      name: 'emailDescription',
      type: 'text',
      group: 'voyageDescription',
      title: 'Description email',
      hidden: true,
    }),
    defineField({
      name: 'levelBadgeOrder',
      type: 'number',
      title: 'Position du badge niveau de difficulté',
      description: 'Index (commençant à 0) où afficher le badge de niveau de difficulté dans la liste des chips. Laisser vide ou mettre -1 pour l\'afficher à la fin.',
      group: 'badges',
      validation: (rule: any) => rule.min(-1).integer(),
    }),
    defineField({
      name: 'badges',
      type: 'array',
      title: 'Badges du voyage',
      description: 'Sélectionnez et personnalisez les badges pour ce voyage',
      of: [
        {
          type: 'object',
          fields: [
            {
              name: 'badge',
              type: 'reference',
              to: [{ type: 'badge' }],
              title: 'Badge',
              validation: (rule: any) => rule.required(),
            } as any,
            {
              name: 'variable1Value',
              type: 'string',
              title: 'Variable 1 (optionnel)',
              description: 'Remplace {var1} dans le texte du badge (ex: "2", "10", "Paris", etc.)',
            } as any,
            {
              name: 'variable2Value',
              type: 'string',
              title: 'Variable 2 (optionnel)',
              description: 'Remplace {var2} dans le texte du badge (ex: "6", "15", "Lyon", etc.)',
            } as any,
            {
              name: 'overrideText',
              type: 'string',
              title: 'Remplacer complètement le texte (optionnel)',
              description: 'Remplace entièrement le texte du badge (utiliser uniquement en cas exceptionnel)',
            } as any,
          ],
          preview: {
            select: {
              badgeText: 'badge.text',
              badgePicto: 'badge.picto',
              variable1Value: 'variable1Value',
              variable2Value: 'variable2Value',
              overrideText: 'overrideText',
            },
            prepare({ badgeText, badgePicto, variable1Value, variable2Value, overrideText }: any) {
              // Priority: overrideText > variable replacement > default badge text
              let displayText = badgeText || 'Badge'

              if (overrideText) {
                displayText = overrideText
              } else if (badgeText) {
                // Replace variables
                if (variable1Value) {
                  displayText = displayText.replace(/\{var1\}/g, variable1Value)
                }
                if (variable2Value) {
                  displayText = displayText.replace(/\{var2\}/g, variable2Value)
                }
              }

              // Build subtitle
              let subtitle = 'Badge standard'
              if (overrideText) {
                subtitle = 'Texte personnalisé'
              } else if (variable1Value || variable2Value) {
                const vars = [variable1Value, variable2Value].filter(Boolean).join(', ')
                subtitle = `Variables: ${vars}`
              }

              return {
                title: displayText,
                subtitle,
                media: badgePicto,
              }
            },
          },
        },
      ],
      group: 'badges',
    }),
    defineField({
      name: 'programmeBlock',
      type: 'array',
      group: 'programme',
      title: 'Bloc programme',
      of: [
        {
          type: 'object',
          fields: [
            { name: 'title', type: 'string' } as any,
            { name: 'badgeText', type: 'string' } as any,
            { name: 'description', title: 'Description de la journée', type: 'array', of: [richTextBlock] } as any,
            {
              name: 'photo', type: 'image', options: {
                hotspot: true, aiAssist: {
                  imageDescriptionField: 'alt',
                },
              }
            } as any,
            { name: 'denivellation', title: 'Denivellation', type: 'string' } as any,
            { name: 'road', title: 'Description du temps de trajet', type: 'string' } as any,
            { name: 'night', title: 'Description de la nuitée', type: 'string' } as any,
          ],
        },
      ],
    }),
    defineField({
      name: 'pricingDetailsBlock',
      type: 'object',
      group: 'pricing',
      title: 'Détails du prix',
      fields: [
        { name: 'listInclude', type: 'array', title: 'Ce qui est inclus', of: [richTextBlock] } as any,
        { name: 'listExclude', type: 'array', title: 'Ce qui est exclus', of: [richTextBlock] } as any,
      ],
    }),
    defineField({
      name: 'closingDays',
      type: 'number',
      group: ['pricing', 'requiredBMS'],
      title: 'Nombre de jours de fermeture des dates (si valeur = 30, la date sera vue comme complète 30 jours avant le départ)',
      description: 'Nombre de jours pour la fermeture du voyage',
      initialValue: 30,
    }),
    defineField({
      name: 'pricing',
      type: 'object',
      group: 'pricing',
      title: 'Prix',
      fields: [
        { name: 'startingPrice', type: 'number' } as any,
        // LEGACY #
        { name: 'lastMinuteAvailable', type: 'boolean', hidden: true } as any,
        { name: 'lastMinuteReduction', type: 'number' } as any,
        // LEGACY #
        { name: 'earlyBirdAvailable', type: 'boolean', hidden: true } as any,
        { name: 'earlyBirdReduction', type: 'number' } as any,
        { name: 'maxTravelers', type: 'number' } as any,
        { name: 'minTravelersToConfirm', type: 'number' } as any,
        { name: 'indivRoom', type: 'boolean' } as any,
        { name: 'forcedIndivRoom', type: 'boolean' } as any,
        { name: 'indivRoomPrice', type: 'number' } as any,
        // LEGACY #
        { name: 'cseReduction', type: 'number', hidden: true } as any,
        // LEGACY #
        { name: 'cseAvailable', type: 'boolean', hidden: true } as any,
        { name: 'childrenPromo', type: 'number' } as any,
        { name: 'childrenAge', type: 'number', initialValue: 12 } as any,
        // LEGACY #
        { name: 'airportCode', type: 'array', of: [{ type: 'string' }], hidden: true } as any,
        { name: 'capExploraction', 'type': 'boolean', description: 'Si coché, assurance cap-exploraction sinon cap-explorer', initialValue: false } as any,
      ],
    }),
    defineField({
      name: 'accompanistsDescription',
      type: 'array',
      of: [richTextBlock],
      group: 'accompanists',
      title: 'Description accompagnants',
    }),
    defineField({
      name: 'accompanistsList',
      type: 'array',
      group: 'accompanists',
      title: 'Liste accompagnants',
      of: [
        {
          type: 'object',
          fields: [
            { name: 'name', title: 'Nom', type: 'string' } as any,
            { name: 'description', title: 'Description', type: 'array', of: [richTextBlock] } as any,
            { name: 'role', title: 'Rôle', type: 'string' } as any,
            {
              name: 'image', type: 'image', options: {
                hotspot: true, aiAssist: {
                  imageDescriptionField: 'alt',
                },
              }
            } as any,
          ],
        },
      ],
    }),
    defineField({
      name: 'housingBlock',
      type: 'array',
      group: 'housing',
      title: 'Bloc logement',
      of: [
        {
          type: 'object',
          fields: [
            { name: 'title', type: 'string' } as any,
            { name: 'housingType', title: 'Type de logement', type: 'string' } as any,
            { name: 'housingMood', title: 'Ambiance du logement', type: 'array', of: [richTextBlock] } as any,
            {
              name: 'image',
              type: 'array',
              of: [
                {
                  type: 'image',
                  options: {
                    hotspot: true, aiAssist: {
                      imageDescriptionField: 'alt',
                    },
                  },
                  fields: [{ name: 'alt', type: 'string' } as any],
                },
              ],
            } as any,
          ],
        },
      ],
    }),
    defineField({
      name: 'photosList',
      type: 'array',
      group: 'photoGallery',
      of: [
        { type: 'image', options: { hotspot: true }, fields: [{ name: 'alt', type: 'string' } as any] },
      ],
      title: 'Liste de photos dans la galerie',
    }),
    defineField({
      name: 'videoLinks',
      type: 'array',
      of: [{ type: 'url' }],
      group: 'basic',
      title: 'Liens de videos',
    }),
    defineField({
      name: 'faqBlock',
      type: 'array',
      group: 'faq',
      title: 'Bloc FAQ',
      of: [
        {
          type: 'object',
          fields: [
            { name: 'question', type: 'string' } as any,
            { name: 'answer', type: 'array', of: [richTextBlock] } as any,
          ],
        },
      ] as any,
    }),
    // Questions posées à chaque voyageur dans son profil de l'Espace Voyageur
    // (/mon-espace), en plus de la pièce, du régime et du contact d'urgence.
    // Règles côté site : server/utils/espaceProfil.js (normaliserQuestions,
    // validerReponses). Les réponses sont rangées sous la CLÉ : la changer
    // perd les réponses déjà données.
    defineField({
      name: 'questionsVoyageurs',
      type: 'array',
      group: 'espaceVoyageur',
      title: 'Questions aux voyageurs',
      description:
        'Questions propres à ce voyage, posées à chaque voyageur dans son profil (Espace Voyageur). '
        + 'Ex. : pointure, taille de veste, poids pour le portage. Les réponses remontent dans Ulysse.',
      validation: Rule => Rule.max(20).custom((questions) => {
        const cles = (questions as any[] || []).map(q => q?.cle).filter(Boolean)
        const doublon = cles.find((c, i) => cles.indexOf(c) !== i)
        return doublon ? `La clé « ${doublon} » est utilisée deux fois.` : true
      }),
      of: [
        {
          type: 'object',
          name: 'questionVoyageur',
          title: 'Question',
          fields: [
            {
              name: 'libelle',
              title: 'Question',
              type: 'string',
              description: 'Telle que le voyageur la lit. Ex. : « Votre pointure ».',
              validation: (Rule: any) => Rule.required().max(160),
            },
            {
              name: 'cle',
              title: 'Clé',
              type: 'string',
              description:
                'Identifiant stable de la question (minuscules, chiffres, « _ »). Ex. : pointure. '
                + 'Ne la changez plus une fois des réponses reçues : elles y sont rangées.',
              validation: (Rule: any) => Rule.required().regex(/^[a-z][a-z0-9_]{1,39}$/, { name: 'clé' }),
            },
            {
              name: 'aide',
              title: 'Aide',
              type: 'string',
              description: 'Précision affichée sous la question (facultatif).',
              validation: (Rule: any) => Rule.max(300),
            },
            {
              name: 'type',
              title: 'Type de réponse',
              type: 'string',
              initialValue: 'choix',
              options: {
                list: [
                  { title: 'Choix dans une liste', value: 'choix' },
                  { title: 'Texte libre', value: 'texte' },
                  { title: 'Nombre', value: 'nombre' },
                ],
                layout: 'radio',
                direction: 'horizontal',
              },
              validation: (Rule: any) => Rule.required(),
            },
            {
              name: 'options',
              title: 'Choix proposés',
              type: 'array',
              of: [{ type: 'string' }],
              description: 'Au moins deux. Renommer un choix efface les réponses qui le citaient.',
              hidden: ({ parent }: any) => parent?.type !== 'choix',
              validation: (Rule: any) => Rule.custom((options: string[] | undefined, context: any) => {
                if (context.parent?.type !== 'choix') return true
                const propres = (options || []).map(o => String(o || '').trim()).filter(Boolean)
                if (propres.length < 2) return 'Indiquez au moins deux choix.'
                if (new Set(propres).size !== propres.length) return 'Deux choix sont identiques.'
                return true
              }),
            },
            {
              name: 'unite',
              title: 'Unité',
              type: 'string',
              description: 'Affichée après le nombre. Ex. : kg, cm, pointure EU.',
              hidden: ({ parent }: any) => parent?.type !== 'nombre',
              validation: (Rule: any) => Rule.max(20),
            },
            {
              name: 'min',
              title: 'Minimum',
              type: 'number',
              hidden: ({ parent }: any) => parent?.type !== 'nombre',
            },
            {
              name: 'max',
              title: 'Maximum',
              type: 'number',
              hidden: ({ parent }: any) => parent?.type !== 'nombre',
              validation: (Rule: any) => Rule.custom((max: number | undefined, context: any) => {
                const min = context.parent?.min
                return typeof max === 'number' && typeof min === 'number' && max < min ? 'Le maximum est inférieur au minimum.' : true
              }),
            },
            {
              name: 'reutilisable',
              title: 'Réponse personnelle, reprise d\'un voyage à l\'autre',
              type: 'boolean',
              description:
                'Ex. pointure, taille de veste. Quand le voyageur reprend son profil d\'un voyage précédent, '
                + 'la réponse est recopiée si ce voyage-là posait une question de MÊME CLÉ : gardez la même clé '
                + 'd\'un voyage à l\'autre (ex. « pointure »). Une réponse qui ne vaut plus (choix retiré, nombre '
                + 'hors bornes) n\'est pas reprise.',
              initialValue: false,
            },
            {
              name: 'obligatoire',
              title: 'Réponse attendue',
              type: 'boolean',
              description: 'Compte dans la complétude du profil (« à compléter » tant qu\'elle manque).',
              initialValue: false,
            },
          ],
          preview: {
            select: { title: 'libelle', type: 'type', cle: 'cle', obligatoire: 'obligatoire', reutilisable: 'reutilisable' },
            prepare: ({ title, type, cle, obligatoire, reutilisable }: any) => ({
              title: title || '(question sans libellé)',
              subtitle: [{ choix: 'Choix', texte: 'Texte', nombre: 'Nombre' }[type as string] || type, cle, obligatoire ? 'attendue' : null, reutilisable ? 'reprise' : null].filter(Boolean).join(' · '),
            }),
          },
        },
      ],
    }),
    defineField({
      name: 'seo',
      title: 'SEO Settings',
      type: 'seo',
      description: 'Configuration SEO pour le voyage',
      group: 'seo',
    }),
  ],
})
