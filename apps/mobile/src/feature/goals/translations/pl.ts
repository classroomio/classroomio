import type { TranslatedMessages } from '@/feature/i18n/types/i18n';

import type { en } from './en';

export const pl: TranslatedMessages<typeof en> = {
  streakDays: {
    one: 'Seria: {count} dzień',
    few: 'Seria: {count} dni',
    many: 'Seria: {count} dni',
    other: 'Seria: {count} dnia'
  },
  noStreak: 'Brak serii',
  noStreakDescription: 'Ukończ lekcję, prześlij ćwiczenie lub weź udział w zajęciach na żywo, aby ją rozpocząć.',
  activeToday: 'Dziś już się uczyłeś, więc Twoja seria jest bezpieczna.',
  notActiveToday: 'Ukończ dziś lekcję, aby utrzymać serię.',
  bestStreak: {
    one: 'Najdłuższa seria: {count} dzień',
    few: 'Najdłuższa seria: {count} dni',
    many: 'Najdłuższa seria: {count} dni',
    other: 'Najdłuższa seria: {count} dnia'
  },
  dayActive: '{day}, nauka',
  dayInactive: '{day}, bez nauki',
  weeklyTitle: 'Tygodniowy cel nauki',
  weeklyProgress: '{completed} z {target} lekcji w tym tygodniu',
  weeklyReached: 'W tym tygodniu cel został osiągnięty.',
  weeklyCount: '{completed} z {target} lekcji',
  weeklyOverTarget: {
    one: '{count} lekcja w tym tygodniu',
    few: '{count} lekcje w tym tygodniu',
    many: '{count} lekcji w tym tygodniu',
    other: '{count} lekcji w tym tygodniu'
  },
  targetTitle: 'Lekcje w tygodniu',
  targetDescription: 'Ustaw cel dopasowany do Twojego planu',
  targetLabel: {
    one: '{count} lekcja w tygodniu',
    few: '{count} lekcje w tygodniu',
    many: '{count} lekcji w tygodniu',
    other: '{count} lekcji w tygodniu'
  },
  lowerTarget: 'Obniż cel tygodniowy',
  raiseTarget: 'Podnieś cel tygodniowy',
  goalNotSaved: 'Nie zapisano celu tygodniowego',
  milestonesTitle: 'Kamienie milowe',
  milestoneName: {
    one: 'Seria {count} dnia',
    few: 'Seria {count} dni',
    many: 'Seria {count} dni',
    other: 'Seria {count} dnia'
  },
  milestoneAchieved: 'Osiągnięto',
  milestoneRemaining: {
    one: 'Został {count} dzień',
    few: 'Zostały {count} dni',
    many: 'Zostało {count} dni',
    other: 'Zostało {count} dnia'
  },
  streakUnit: { one: 'dzień z rzędu', few: 'dni z rzędu', many: 'dni z rzędu', other: 'dnia z rzędu' },
  weeklyRemaining: {
    one: 'Jeszcze {count} do celu w tym tygodniu',
    few: 'Jeszcze {count} do celu w tym tygodniu',
    many: 'Jeszcze {count} do celu w tym tygodniu',
    other: 'Jeszcze {count} do celu w tym tygodniu'
  },
  loadError: 'Nie wczytano celów',
  welcomeTitle: {
    one: 'Seria: {count} dzień',
    few: 'Seria: {count} dni',
    many: 'Seria: {count} dni',
    other: 'Seria: {count} dnia'
  },
  welcomeBack: 'Witaj ponownie, {name}.',
  streakToday: 'Dziś',
  welcomeDescription: 'Naucz się dziś czegoś, aby ją kontynuować.',
  welcomeDescriptionActive: 'Dziś już się uczyłeś.',
  welcomeResume: 'Kontynuuj od miejsca, w którym skończyłeś',
  welcomeExplore: 'Odkryj nowe kursy',
  learnNow: 'Ucz się teraz',
  lastSevenDays: 'Ostatnie 7 dni',
  lessonsTotal: {
    one: 'Ukończono {count} lekcję',
    few: 'Ukończono {count} lekcje',
    many: 'Ukończono {count} lekcji',
    other: 'Ukończono {count} lekcji'
  },
  dayLessons: {
    one: '{day}, {count} lekcja',
    few: '{day}, {count} lekcje',
    many: '{day}, {count} lekcji',
    other: '{day}, {count} lekcji'
  },
  dailyReminder: 'Codzienne przypomnienie',
  dailyReminderDescription: '{time} · tylko jeśli jeszcze się nie uczyłeś',
  reminderNotSaved: 'Nie zapisano ustawienia przypomnień',
  welcomeMovedTitle: 'Twoja seria jest teraz w zakładce Cele',
  welcomeMovedDescription: 'Otwórz kartę Cele, aby zobaczyć swój tydzień i cel tygodniowy.'
};
