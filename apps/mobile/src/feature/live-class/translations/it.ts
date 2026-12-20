import type { TranslatedMessages } from '@/feature/i18n/types/i18n';

import type { en } from './en';

export const it: TranslatedMessages<typeof en> = {
  upcomingTitle: 'Prossime lezioni dal vivo',
  liveNow: 'In diretta ora',
  timeRange: '{day}, {start}–{end}',
  timeAt: '{day}, {start}',
  courseWithHost: '{course} · {host}',
  register: 'Iscriviti',
  registered: 'Iscritto',
  cancelRegistration: 'Annulla iscrizione',
  joinNow: 'Partecipa ora',
  addToCalendar: 'Aggiungi al calendario',
  paidCourse: 'Iscriviti dal sito web per partecipare.',
  registerFailed: 'L’iscrizione non è riuscita',
  unregisterFailed: 'L’iscrizione non è stata annullata',
  calendarFailed: 'Il calendario non si è aperto',
  liveToday: 'In diretta oggi',
  registeredHint: 'Mostra le opzioni per aggiungerla al calendario o annullare',
  openSchedule: 'Apri il calendario',
  today: 'Oggi',
  tomorrow: 'Domani',
  nextWeekday: '{day} della prossima settimana',
  dayAtTime: '{day} · {time}',
  detailWithLength: '{lead} · {minutes} min',
  cohortGoalDue: 'Scadenza obiettivo della coorte · {cohort}',
  scheduleTitle: 'Calendario',
  scheduleOffline:
    'Viene mostrato il calendario salvato. Per partecipare a una sessione dal vivo serve una connessione.',
  scheduleLoadError: 'Il calendario non è stato caricato',
  scheduleEmptyTitle: 'Nessun evento in programma',
  scheduleEmptyDescription: 'Le lezioni dal vivo e le scadenze di coorte dei tuoi corsi sono elencate con le loro date.'
};
