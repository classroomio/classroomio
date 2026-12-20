import type { TranslatedMessages } from '@/feature/i18n/types/i18n';

import type { en } from './en';

export const ru: TranslatedMessages<typeof en> = {
  streakDays: {
    one: 'Серия: {count} день',
    few: 'Серия: {count} дня',
    many: 'Серия: {count} дней',
    other: 'Серия: {count} дня'
  },
  noStreak: 'Серии пока нет',
  noStreakDescription: 'Пройдите урок, отправьте задание или посетите онлайн-занятие, чтобы начать серию.',
  activeToday: 'Сегодня вы уже учились, так что серия в безопасности.',
  notActiveToday: 'Пройдите сегодня урок, чтобы продолжить серию.',
  bestStreak: {
    one: 'Самая длинная серия: {count} день',
    few: 'Самая длинная серия: {count} дня',
    many: 'Самая длинная серия: {count} дней',
    other: 'Самая длинная серия: {count} дня'
  },
  dayActive: '{day}, есть занятия',
  dayInactive: '{day}, без занятий',
  weeklyTitle: 'Цель обучения на неделю',
  weeklyProgress: '{completed} из {target} уроков на этой неделе',
  weeklyReached: 'Вы достигли цели на этой неделе.',
  weeklyCount: '{completed} из {target} уроков',
  weeklyOverTarget: {
    one: '{count} урок на этой неделе',
    few: '{count} урока на этой неделе',
    many: '{count} уроков на этой неделе',
    other: '{count} урока на этой неделе'
  },
  targetTitle: 'Уроков в неделю',
  targetDescription: 'Поставьте цель, которая подходит вашему графику',
  targetLabel: {
    one: '{count} урок в неделю',
    few: '{count} урока в неделю',
    many: '{count} уроков в неделю',
    other: '{count} урока в неделю'
  },
  lowerTarget: 'Уменьшить цель на неделю',
  raiseTarget: 'Увеличить цель на неделю',
  goalNotSaved: 'Цель на неделю не сохранена',
  milestonesTitle: 'Достижения',
  milestoneName: {
    one: 'Серия в {count} день',
    few: 'Серия в {count} дня',
    many: 'Серия в {count} дней',
    other: 'Серия в {count} дня'
  },
  milestoneAchieved: 'Получено',
  milestoneRemaining: {
    one: 'Остался {count} день',
    few: 'Осталось {count} дня',
    many: 'Осталось {count} дней',
    other: 'Осталось {count} дня'
  },
  streakUnit: { one: 'день подряд', few: 'дня подряд', many: 'дней подряд', other: 'дня подряд' },
  weeklyRemaining: {
    one: 'До цели на этой неделе остался {count}',
    few: 'До цели на этой неделе осталось {count}',
    many: 'До цели на этой неделе осталось {count}',
    other: 'До цели на этой неделе осталось {count}'
  },
  loadError: 'Цели не загрузились',
  welcomeTitle: {
    one: 'Серия: {count} день',
    few: 'Серия: {count} дня',
    many: 'Серия: {count} дней',
    other: 'Серия: {count} дня'
  },
  welcomeBack: 'С возвращением, {name}.',
  streakToday: 'Сегодня',
  welcomeDescription: 'Позанимайтесь сегодня, чтобы продолжить её.',
  welcomeDescriptionActive: 'Сегодня вы уже занимались.',
  welcomeResume: 'Продолжить с того же места',
  welcomeExplore: 'Найти новые курсы',
  learnNow: 'Учиться сейчас',
  lastSevenDays: 'Последние 7 дней',
  lessonsTotal: {
    one: 'Завершён {count} урок',
    few: 'Завершено {count} урока',
    many: 'Завершено {count} уроков',
    other: 'Завершено {count} урока'
  },
  dayLessons: {
    one: '{day}, {count} урок',
    few: '{day}, {count} урока',
    many: '{day}, {count} уроков',
    other: '{day}, {count} урока'
  },
  dailyReminder: 'Ежедневное напоминание',
  dailyReminderDescription: '{time} · только если вы ещё не учились',
  reminderNotSaved: 'Настройка напоминания не сохранена',
  welcomeMovedTitle: 'Ваша серия теперь в разделе «Цели»',
  welcomeMovedDescription: 'Откройте вкладку «Цели», чтобы увидеть свою неделю и недельную цель.'
};
