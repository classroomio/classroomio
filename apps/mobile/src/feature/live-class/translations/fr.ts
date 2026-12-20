import type { TranslatedMessages } from '@/feature/i18n/types/i18n';

import type { en } from './en';

export const fr: TranslatedMessages<typeof en> = {
  upcomingTitle: 'Prochains cours en direct',
  liveNow: 'En direct',
  timeRange: '{day}, {start}–{end}',
  timeAt: '{day}, {start}',
  courseWithHost: '{course} · {host}',
  register: 'S’inscrire',
  registered: 'Inscrit',
  cancelRegistration: 'Annuler l’inscription',
  joinNow: 'Rejoindre',
  addToCalendar: 'Ajouter au calendrier',
  paidCourse: 'Inscrivez-vous sur le site web pour y assister.',
  registerFailed: 'L’inscription n’a pas abouti',
  unregisterFailed: 'Votre inscription n’a pas été annulée',
  calendarFailed: 'Le calendrier ne s’est pas ouvert',
  liveToday: 'En direct aujourd’hui',
  registeredHint: 'Affiche les options pour l’ajouter à votre agenda ou annuler',
  openSchedule: 'Ouvrir le planning',
  today: 'Aujourd’hui',
  tomorrow: 'Demain',
  nextWeekday: '{day} prochain',
  dayAtTime: '{day} · {time}',
  detailWithLength: '{lead} · {minutes} min',
  cohortGoalDue: 'Échéance de l’objectif de cohorte · {cohort}',
  scheduleTitle: 'Planning',
  scheduleOffline: 'Votre planning enregistré est affiché. Rejoindre une session en direct nécessite une connexion.',
  scheduleLoadError: 'Votre planning n’a pas été chargé',
  scheduleEmptyTitle: 'Rien de prévu',
  scheduleEmptyDescription:
    'Les sessions en direct et les échéances de cohorte de vos cours sont listées avec leurs dates.'
};
