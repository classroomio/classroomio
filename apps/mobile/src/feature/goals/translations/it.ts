import type { TranslatedMessages } from '@/feature/i18n/types/i18n';

import type { en } from './en';

export const it: TranslatedMessages<typeof en> = {
  streakDays: { one: 'Serie di {count} giorno', other: 'Serie di {count} giorni' },
  noStreak: 'Ancora nessuna serie',
  noStreakDescription:
    'Completa una lezione, consegna un esercizio o partecipa a una lezione dal vivo per iniziarne una.',
  activeToday: 'Oggi hai studiato, quindi la tua serie è al sicuro.',
  notActiveToday: 'Completa una lezione oggi per mantenere la serie.',
  bestStreak: { one: 'Serie più lunga: {count} giorno', other: 'Serie più lunga: {count} giorni' },
  dayActive: '{day}, attivo',
  dayInactive: '{day}, nessuna attività',
  weeklyTitle: 'Obiettivo di apprendimento settimanale',
  weeklyProgress: '{completed} di {target} lezioni questa settimana',
  weeklyReached: 'Hai raggiunto l’obiettivo di questa settimana.',
  weeklyCount: '{completed} di {target} lezioni',
  weeklyOverTarget: { one: '{count} lezione questa settimana', other: '{count} lezioni questa settimana' },
  targetTitle: 'Lezioni a settimana',
  targetDescription: 'Imposta un obiettivo adatto ai tuoi impegni',
  targetLabel: { one: '{count} lezione a settimana', other: '{count} lezioni a settimana' },
  lowerTarget: 'Riduci l’obiettivo settimanale',
  raiseTarget: 'Aumenta l’obiettivo settimanale',
  goalNotSaved: 'L’obiettivo settimanale non è stato salvato',
  milestonesTitle: 'Traguardi',
  milestoneName: { one: 'Serie di {count} giorno', other: 'Serie di {count} giorni' },
  milestoneAchieved: 'Raggiunto',
  milestoneRemaining: { one: 'Manca {count} giorno', other: 'Mancano {count} giorni' },
  streakUnit: { one: 'giorno di fila', other: 'giorni di fila' },
  weeklyRemaining: {
    one: 'Ne manca {count} per raggiungere l’obiettivo di questa settimana',
    other: 'Ne mancano {count} per raggiungere l’obiettivo di questa settimana'
  },
  loadError: 'I tuoi obiettivi non sono stati caricati',
  welcomeTitle: { one: 'Serie di {count} giorno', other: 'Serie di {count} giorni' },
  welcomeBack: 'Bentornato, {name}.',
  streakToday: 'Oggi',
  welcomeDescription: 'Studia qualcosa oggi per continuarla.',
  welcomeDescriptionActive: 'Oggi hai già studiato.',
  welcomeResume: 'Riprendi da dove avevi lasciato',
  welcomeExplore: 'Esplora nuovi corsi',
  learnNow: 'Studia ora',
  lastSevenDays: 'Ultimi 7 giorni',
  lessonsTotal: { one: '{count} lezione completata', other: '{count} lezioni completate' },
  dayLessons: { one: '{day}, {count} lezione', other: '{day}, {count} lezioni' },
  dailyReminder: 'Promemoria giornaliero',
  dailyReminderDescription: '{time} · solo se non hai ancora studiato',
  reminderNotSaved: 'L’impostazione del promemoria non è stata salvata',
  welcomeMovedTitle: 'La tua serie ora è in Obiettivi',
  welcomeMovedDescription: 'Apri la scheda Obiettivi per vedere la settimana e l’obiettivo settimanale.'
};
