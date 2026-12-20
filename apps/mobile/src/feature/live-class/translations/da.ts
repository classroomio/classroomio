import type { TranslatedMessages } from '@/feature/i18n/types/i18n';

import type { en } from './en';

export const da: TranslatedMessages<typeof en> = {
  upcomingTitle: 'Kommende liveundervisning',
  liveNow: 'Live nu',
  timeRange: '{day}, {start}–{end}',
  timeAt: '{day}, {start}',
  courseWithHost: '{course} · {host}',
  register: 'Tilmeld',
  registered: 'Tilmeldt',
  cancelRegistration: 'Annuller tilmelding',
  joinNow: 'Deltag nu',
  addToCalendar: 'Føj til kalender',
  paidCourse: 'Tilmeld dig på hjemmesiden for at deltage.',
  registerFailed: 'Du blev ikke tilmeldt',
  unregisterFailed: 'Din tilmelding blev ikke annulleret',
  calendarFailed: 'Kalenderen blev ikke åbnet',
  liveToday: 'Live i dag',
  registeredHint: 'Viser muligheder for at føje den til din kalender eller annullere',
  openSchedule: 'Åbn kalender',
  today: 'I dag',
  tomorrow: 'I morgen',
  nextWeekday: 'Næste {day}',
  dayAtTime: '{day} · {time}',
  detailWithLength: '{lead} · {minutes} min.',
  cohortGoalDue: 'Kohortemål forfalder · {cohort}',
  scheduleTitle: 'Kalender',
  scheduleOffline: 'Viser din gemte kalender. Det kræver forbindelse at deltage i en live-session.',
  scheduleLoadError: 'Din kalender blev ikke indlæst',
  scheduleEmptyTitle: 'Intet planlagt',
  scheduleEmptyDescription: 'Live-sessioner og kohortefrister i dine kurser vises med deres datoer.'
};
