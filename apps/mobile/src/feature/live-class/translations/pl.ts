import type { TranslatedMessages } from '@/feature/i18n/types/i18n';

import type { en } from './en';

export const pl: TranslatedMessages<typeof en> = {
  upcomingTitle: 'Nadchodzące zajęcia na żywo',
  liveNow: 'Teraz na żywo',
  timeRange: '{day}, {start}–{end}',
  timeAt: '{day}, {start}',
  courseWithHost: '{course} · {host}',
  register: 'Zapisz się',
  registered: 'Zapisano',
  cancelRegistration: 'Anuluj zapis',
  joinNow: 'Dołącz teraz',
  addToCalendar: 'Dodaj do kalendarza',
  paidCourse: 'Zapisz się na stronie internetowej, aby wziąć udział.',
  registerFailed: 'Nie zapisano Cię',
  unregisterFailed: 'Nie anulowano zapisu',
  calendarFailed: 'Nie otwarto kalendarza',
  liveToday: 'Na żywo dzisiaj',
  registeredHint: 'Pokazuje opcje dodania do kalendarza lub anulowania',
  openSchedule: 'Otwórz harmonogram',
  today: 'Dzisiaj',
  tomorrow: 'Jutro',
  nextWeekday: '{day} w przyszłym tygodniu',
  dayAtTime: '{day} · {time}',
  detailWithLength: '{lead} · {minutes} min',
  cohortGoalDue: 'Termin celu kohorty · {cohort}',
  scheduleTitle: 'Harmonogram',
  scheduleOffline: 'Wyświetlany jest zapisany harmonogram. Dołączenie do sesji na żywo wymaga połączenia.',
  scheduleLoadError: 'Nie udało się wczytać harmonogramu',
  scheduleEmptyTitle: 'Nic nie zaplanowano',
  scheduleEmptyDescription: 'Zajęcia na żywo i terminy kohort z Twoich kursów są wymienione z datami.'
};
