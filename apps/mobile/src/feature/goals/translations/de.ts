import type { TranslatedMessages } from '@/feature/i18n/types/i18n';

import type { en } from './en';

export const de: TranslatedMessages<typeof en> = {
  streakDays: { one: '{count} Tag in Folge', other: '{count} Tage in Folge' },
  noStreak: 'Noch keine Serie',
  noStreakDescription:
    'Schließen Sie eine Lektion ab, reichen Sie eine Übung ein oder nehmen Sie an einer Live-Sitzung teil, um eine zu beginnen.',
  activeToday: 'Sie haben heute gelernt, Ihre Serie ist also sicher.',
  notActiveToday: 'Schließen Sie heute eine Lektion ab, um Ihre Serie fortzusetzen.',
  bestStreak: { one: 'Längste Serie: {count} Tag', other: 'Längste Serie: {count} Tage' },
  dayActive: '{day}, gelernt',
  dayInactive: '{day}, nicht gelernt',
  weeklyTitle: 'Wöchentliches Lernziel',
  weeklyProgress: '{completed} von {target} Lektionen diese Woche',
  weeklyReached: 'Sie haben Ihr Ziel diese Woche erreicht.',
  weeklyCount: '{completed} von {target} Lektionen',
  weeklyOverTarget: { one: '{count} Lektion diese Woche', other: '{count} Lektionen diese Woche' },
  targetTitle: 'Lektionen pro Woche',
  targetDescription: 'Legen Sie ein Ziel fest, das zu Ihrem Zeitplan passt',
  targetLabel: { one: '{count} Lektion pro Woche', other: '{count} Lektionen pro Woche' },
  lowerTarget: 'Wochenziel senken',
  raiseTarget: 'Wochenziel erhöhen',
  goalNotSaved: 'Ihr Wochenziel wurde nicht gespeichert',
  milestonesTitle: 'Meilensteine',
  milestoneName: { one: '{count} Tag in Folge', other: '{count} Tage in Folge' },
  milestoneAchieved: 'Erreicht',
  milestoneRemaining: { one: 'Noch {count} Tag', other: 'Noch {count} Tage' },
  streakUnit: { one: 'Tag in Folge', other: 'Tage in Folge' },
  weeklyRemaining: {
    one: 'Noch {count} bis zu Ihrem Ziel diese Woche',
    other: 'Noch {count} bis zu Ihrem Ziel diese Woche'
  },
  loadError: 'Ihre Ziele wurden nicht geladen',
  welcomeTitle: { one: '{count} Tag in Folge', other: '{count} Tage in Folge' },
  welcomeBack: 'Willkommen zurück, {name}.',
  streakToday: 'Heute',
  welcomeDescription: 'Lernen Sie heute etwas, um sie fortzusetzen.',
  welcomeDescriptionActive: 'Sie haben heute bereits gelernt.',
  welcomeResume: 'Dort weitermachen, wo Sie aufgehört haben',
  welcomeExplore: 'Neue Kurse entdecken',
  learnNow: 'Jetzt lernen',
  lastSevenDays: 'Letzte 7 Tage',
  lessonsTotal: { one: '{count} Lektion abgeschlossen', other: '{count} Lektionen abgeschlossen' },
  dayLessons: { one: '{day}, {count} Lektion', other: '{day}, {count} Lektionen' },
  dailyReminder: 'Tägliche Erinnerung',
  dailyReminderDescription: '{time} · nur wenn Sie noch nicht gelernt haben',
  reminderNotSaved: 'Ihre Erinnerungseinstellung wurde nicht gespeichert',
  welcomeMovedTitle: 'Ihre Serie finden Sie jetzt unter Ziele',
  welcomeMovedDescription: 'Öffnen Sie den Tab Ziele, um Ihre Woche und Ihr Wochenziel zu sehen.'
};
