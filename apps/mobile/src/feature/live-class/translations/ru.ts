import type { TranslatedMessages } from '@/feature/i18n/types/i18n';

import type { en } from './en';

export const ru: TranslatedMessages<typeof en> = {
  upcomingTitle: 'Ближайшие онлайн-занятия',
  liveNow: 'Идёт сейчас',
  timeRange: '{day}, {start}–{end}',
  timeAt: '{day}, {start}',
  courseWithHost: '{course} · {host}',
  register: 'Записаться',
  registered: 'Вы записаны',
  cancelRegistration: 'Отменить запись',
  joinNow: 'Подключиться',
  addToCalendar: 'Добавить в календарь',
  paidCourse: 'Чтобы участвовать, запишитесь на курс на сайте.',
  registerFailed: 'Не удалось записаться',
  unregisterFailed: 'Запись не отменена',
  calendarFailed: 'Календарь не открылся',
  liveToday: 'Сегодня в эфире',
  registeredHint: 'Показывает варианты: добавить в календарь или отменить',
  openSchedule: 'Открыть расписание',
  today: 'Сегодня',
  tomorrow: 'Завтра',
  nextWeekday: '{day} на следующей неделе',
  dayAtTime: '{day} · {time}',
  detailWithLength: '{lead} · {minutes} мин',
  cohortGoalDue: 'Срок цели когорты · {cohort}',
  scheduleTitle: 'Расписание',
  scheduleOffline: 'Показано сохранённое расписание. Для участия в живой сессии нужно подключение.',
  scheduleLoadError: 'Не удалось загрузить расписание',
  scheduleEmptyTitle: 'Ничего не запланировано',
  scheduleEmptyDescription: 'Живые занятия и сроки когорт в ваших курсах перечислены с датами.'
};
