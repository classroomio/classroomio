import type { TranslatedMessages } from '@/feature/i18n/types/i18n';

import type { en } from './en';

export const de: TranslatedMessages<typeof en> = {
  upcomingTitle: 'Anstehende Live-Sitzungen',
  liveNow: 'Jetzt live',
  timeRange: '{day}, {start}–{end}',
  timeAt: '{day}, {start}',
  courseWithHost: '{course} · {host}',
  register: 'Anmelden',
  registered: 'Angemeldet',
  cancelRegistration: 'Anmeldung zurückziehen',
  joinNow: 'Jetzt teilnehmen',
  addToCalendar: 'Zum Kalender hinzufügen',
  paidCourse: 'Schreiben Sie sich auf der Website ein, um teilzunehmen.',
  registerFailed: 'Sie wurden nicht angemeldet',
  unregisterFailed: 'Ihre Anmeldung wurde nicht zurückgezogen',
  calendarFailed: 'Der Kalender wurde nicht geöffnet',
  liveToday: 'Heute live',
  registeredHint: 'Zeigt Optionen zum Hinzufügen zum Kalender oder zum Zurückziehen',
  openSchedule: 'Zeitplan öffnen',
  today: 'Heute',
  tomorrow: 'Morgen',
  nextWeekday: '{day} nächste Woche',
  dayAtTime: '{day} · {time}',
  detailWithLength: '{lead} · {minutes} Min.',
  cohortGoalDue: 'Kohortenziel fällig · {cohort}',
  scheduleTitle: 'Zeitplan',
  scheduleOffline:
    'Ihr gespeicherter Zeitplan wird angezeigt. Für die Teilnahme an einer Live-Sitzung brauchen Sie eine Verbindung.',
  scheduleLoadError: 'Ihr Zeitplan wurde nicht geladen',
  scheduleEmptyTitle: 'Nichts geplant',
  scheduleEmptyDescription: 'Live-Sitzungen und Kohortenfristen Ihrer Kurse werden mit ihrem Datum aufgeführt.'
};
