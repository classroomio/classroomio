import type { TranslatedMessages } from '@/feature/i18n/types/i18n';

import type { en } from './en';

export const tr: TranslatedMessages<typeof en> = {
  upcomingTitle: 'Yaklaşan canlı dersler',
  liveNow: 'Şu anda canlı',
  timeRange: '{day}, {start}–{end}',
  timeAt: '{day}, {start}',
  courseWithHost: '{course} · {host}',
  register: 'Kaydol',
  registered: 'Kaydoldunuz',
  cancelRegistration: 'Kaydı iptal et',
  joinNow: 'Şimdi katıl',
  addToCalendar: 'Takvime ekle',
  paidCourse: 'Katılmak için web sitesinden kaydolun.',
  registerFailed: 'Kaydınız yapılmadı',
  unregisterFailed: 'Kaydınız iptal edilmedi',
  calendarFailed: 'Takvim açılmadı',
  liveToday: 'Bugün canlı',
  registeredHint: 'Takviminize ekleme veya iptal seçeneklerini gösterir',
  openSchedule: 'Takvimi aç',
  today: 'Bugün',
  tomorrow: 'Yarın',
  nextWeekday: 'Gelecek {day}',
  dayAtTime: '{day} · {time}',
  detailWithLength: '{lead} · {minutes} dk',
  cohortGoalDue: 'Kohort hedefinin son günü · {cohort}',
  scheduleTitle: 'Takvim',
  scheduleOffline: 'Kaydedilmiş takviminiz gösteriliyor. Canlı oturuma katılmak için bağlantı gerekir.',
  scheduleLoadError: 'Takviminiz yüklenemedi',
  scheduleEmptyTitle: 'Planlanmış bir şey yok',
  scheduleEmptyDescription: 'Kurslarınızdaki canlı dersler ve kohort son tarihleri tarihleriyle listelenir.'
};
