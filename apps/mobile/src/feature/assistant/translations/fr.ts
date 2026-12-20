import type { TranslatedMessages } from '@/feature/i18n/types/i18n';

import type { en } from './en';

export const fr: TranslatedMessages<typeof en> = {
  title: 'Demander à l’IA',
  description: 'Sur vos cours et vos objectifs',
  emptyTitle: 'Posez une question sur votre apprentissage',
  emptyDescription: 'Posez une question sur vos cours, les prochaines échéances ou votre objectif hebdomadaire.',
  placeholder: 'Posez une question',
  inputLabel: 'Question pour l’assistant',
  send: 'Envoyer',
  stop: 'Arrêter la réponse',
  stopped: 'La réponse s’est arrêtée. Reposez la question.',
  requestFailed: 'L’assistant n’a pas répondu',
  capReachedTitle: 'Plus de questions ce mois-ci',
  capReachedDescription: 'Votre organisation fixe le nombre de questions par apprenant.',
  poolExhaustedTitle: 'L’assistant n’est pas disponible',
  poolExhaustedDescription: 'Votre organisation a épuisé son quota d’IA pour ce mois.',
  disabledTitle: 'L’assistant est désactivé',
  disabledDescription: 'Votre organisation n’a pas activé le tuteur IA.',
  notConfiguredTitle: 'L’assistant n’est pas disponible',
  notConfiguredDescription: 'Aucun fournisseur d’IA n’est configuré sur ce serveur.',
  noCoursesTitle: 'Inscrivez-vous d’abord à un cours',
  noCoursesDescription: 'L’assistant répond aux questions sur les cours auxquels vous êtes inscrit.',
  sheetTitle: 'ClassroomIO AI',
  greeting:
    'Bonjour {name}, je suis votre assistant d’apprentissage. Posez-moi des questions sur vos cours, vos sessions en direct ou vos objectifs.',
  greetingNoName:
    'Bonjour, je suis votre assistant d’apprentissage. Posez-moi des questions sur vos cours, vos sessions en direct ou vos objectifs.',
  promptNext: 'Que devrais-je apprendre ensuite ?',
  promptLiveClass: 'Quand a lieu ma prochaine session en direct ?',
  promptStreak: 'Où en est ma série ?',
  promptProgress: 'Résume ma progression',
  placeholderAnything: 'Posez une question',
  descriptionTutor: 'Sur vos apprenants et vos cours',
  descriptionAdmin: 'Sur votre académie et votre équipe',
  greetingTutor:
    'Bonjour {name}, je suis votre assistant pédagogique. Posez-moi vos questions sur vos apprenants, vos cours et les rendus.',
  greetingTutorNoName:
    'Bonjour, je suis votre assistant pédagogique. Posez-moi vos questions sur vos apprenants, vos cours et les rendus.',
  greetingAdmin:
    'Bonjour {name}, je suis l’assistant de votre académie. Posez-moi vos questions sur les apprenants, les cours, votre équipe ou ce mois-ci.',
  greetingAdminNoName:
    'Bonjour, je suis l’assistant de votre académie. Posez-moi vos questions sur les apprenants, les cours, votre équipe ou ce mois-ci.',
  promptNudge: 'Qui a besoin d’une relance cette semaine ?',
  promptLowestCompletion: 'Quel cours a le taux d’achèvement le plus bas ?',
  promptSubmissions: 'Résume les rendus récents',
  promptAnnouncement: 'Rédige une annonce',
  promptLearnersOverall: 'Comment se portent les apprenants dans l’ensemble ?',
  promptFastestGrowing: 'Quel cours progresse le plus vite ?',
  promptTeam: 'Qui fait partie de mon équipe ?',
  promptMonth: 'Résume ce mois-ci'
};
