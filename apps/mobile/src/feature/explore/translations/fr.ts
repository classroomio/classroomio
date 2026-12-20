import type { TranslatedMessages } from '@/feature/i18n/types/i18n';

import type { en } from './en';

export const fr: TranslatedMessages<typeof en> = {
  emptyTitle: 'Aucun autre cours',
  emptyDescription: 'Votre organisation ne vous propose aucun autre cours.',
  loadError: 'Les cours n’ont pas pu être chargés',
  courseLoadError: 'Ce cours n’a pas pu être chargé',
  about: 'À propos de ce cours',
  goals: 'Ce que vous allez apprendre',
  requirements: 'Prérequis',
  enroll: 'S’inscrire',
  goToCourse: 'Aller au cours',
  enrolledToast: 'Vous êtes inscrit à {title}',
  enrollFailed: 'L’inscription n’a pas abouti',
  enrollFull: 'Ce cours n’accepte pas de nouveaux apprenants pour le moment. Contactez votre organisation.',
  enrollMembersOnly:
    'Seuls les membres de cette organisation peuvent s’inscrire. Demandez une invitation à un administrateur.',
  enrollUnavailable: 'L’inscription à ce cours n’est pas possible dans l’application.',
  paidNotAvailable: 'L’inscription à ce cours n’est pas possible dans l’application.',
  inviteOnly: 'Votre organisation inscrit les apprenants à ce cours.',
  originalPrice: 'Prix d’origine {price}',
  pathsTitle: 'Parcours',
  coursesTitle: 'Cours',
  searchCatalog: 'Rechercher des parcours et des cours',
  recommendedTitle: 'Recommandé pour vous',
  noMatchesTitle: 'Aucun résultat',
  noMatchesDescription: 'Essayez une autre recherche ou effacez les filtres.',
  catalogNote: 'Rejoignez ici les cours et parcours gratuits. L’inscription payante se fait sur le site web.'
};
