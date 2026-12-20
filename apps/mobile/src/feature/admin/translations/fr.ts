import type { TranslatedMessages } from '@/feature/i18n/types/i18n';

import type { en } from './en';

export const fr: TranslatedMessages<typeof en> = {
  newThisMonth: { one: '+{count} ce mois-ci', other: '+{count} ce mois-ci' },
  activeThisWeek: 'Actifs cette semaine',
  completion: 'Achèvement',
  certificates: 'Certificats',
  learnerTrendA11y: 'Apprenants sur les 30 derniers jours',
  courses: 'Cours',
  draftCount: { one: '{count} brouillon', other: '{count} brouillons' },
  tutors: 'Tuteurs',
  seatsLeft: 'Places restantes',
  loginDayA11y: '{day} : {count}',
  needsAttention: 'Demande votre attention',
  nothingNeedsAttention: 'Aucun cours en brouillon en attente.',
  planUsage: 'Utilisation de l’offre',
  topCourses: 'Cours les plus suivis',
  seeAll: 'Tout voir',
  noCourses: 'Aucun cours publié pour l’instant.',
  tutorActivity: 'Activité des tuteurs',
  noTutors: 'Aucun tuteur pour l’instant.',
  seeAllCount: 'Voir les {count}',
  peopleFootnote: 'Les rôles et la facturation se gèrent sur le web.',
  add: 'Ajouter',
  addPeople: 'Ajouter des personnes',
  emailsLabel: 'Adresses e-mail',
  emailsPlaceholder: 'nom@exemple.com',
  invalidEmails: {
    one: '{count} adresse n’est pas valide : {emails}',
    other: '{count} adresses ne sont pas valides : {emails}'
  },
  sendInvites: 'Envoyer les invitations',
  copyLinkStudent: 'Copier le lien d’invitation apprenant',
  copyLinkTutor: 'Copier le lien d’invitation tuteur',
  linkCopied: 'Lien d’invitation copié',
  linkCopiedDescription: 'Toute personne disposant de ce lien peut rejoindre avec ce rôle.',
  linkTurnedOff: 'Ce lien d’invitation est désactivé',
  linkTurnedOffDescription: 'Activez-le dans les paramètres de l’organisation sur le web.',
  linkFailed: 'Le lien d’invitation n’a pas pu être chargé',
  studentLimitReached: 'Limite d’apprenants atteinte',
  studentLimitDescription: 'Votre offre autorise {limit} apprenants. Modifiez-la sur le web pour en inviter davantage.',
  seatsRemaining: {
    one: 'Il reste {formatted} place d’apprenant dans votre offre.',
    other: 'Il reste {formatted} places d’apprenant dans votre offre.'
  },
  studentsInvited: { one: '{count} apprenant invité', other: '{count} apprenants invités' },
  noStudentsInvited: 'Aucun nouvel apprenant invité',
  importSkipped: {
    one: '{count} ignoré : déjà membre ou dans l’équipe',
    other: '{count} ignorés : déjà membres ou dans l’équipe'
  },
  importOverLimit: {
    one: '{count} non ajouté : limite d’apprenants atteinte',
    other: '{count} non ajoutés : limite d’apprenants atteinte'
  },
  teamInvitesSent: { one: '{count} invitation envoyée', other: '{count} invitations envoyées' },
  teamInvitesFailed: {
    one: '{count} invitation n’a pas été envoyée : {emails}',
    other: '{count} invitations n’ont pas été envoyées : {emails}'
  },
  alreadyOnTeam: 'Déjà dans l’équipe : {emails}. Retirez-les pour envoyer le reste.',
  confirmStudentsTitle: { one: 'Inviter cet étudiant dans l’équipe ?', other: 'Inviter ces étudiants dans l’équipe ?' },
  confirmStudentsBody: {
    one: 'Cette personne est déjà un étudiant de cette organisation : {emails}. Voulez-vous lui envoyer une invitation pour devenir {role} ? Son rôle ne changera qu’après acceptation de l’invitation.',
    other:
      'Ces personnes sont déjà des étudiants de cette organisation : {emails}. Voulez-vous leur envoyer une invitation pour devenir {role} ? Leurs rôles ne changeront qu’après acceptation de l’invitation.'
  },
  sendInvitation: 'Envoyer l’invitation',
  last30Days: '30 derniers jours',
  learnerTotal: { one: '{formatted} apprenant', other: '{formatted} apprenants' },
  acrossOrg: 'dans {org}',
  seatsOf: 'sur {limit} dans votre offre',
  tutorNameAndMore: { one: '{name} et {count} autre', other: '{name} et {count} autres' },
  tutorActive: 'Actif',
  weeklyActivity: 'Activité de la semaine',
  studentLogins: 'Connexions des apprenants',
  draftCourses: { one: '{count} cours en brouillon', other: '{count} cours en brouillon' },
  draftCoursesDetail: '{titles} · à publier sur le web',
  learnerSeats: 'Places apprenants',
  seatsUsed: '{used} sur {limit} utilisées',
  seatsLeftCount: { one: '{formatted} place restante', other: '{formatted} places restantes' },
  groupHeading: '{label} · {count}',
  inviteInstructionsStudent:
    'Saisissez une adresse e-mail par ligne. Chaque personne reçoit une invitation à rejoindre l’organisation en tant qu’apprenant.',
  inviteInstructionsTutor:
    'Saisissez une adresse e-mail par ligne. Chaque personne reçoit une invitation à rejoindre l’organisation en tant que tuteur.'
};
