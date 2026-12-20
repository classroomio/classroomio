import type { TranslatedMessages } from '@/feature/i18n/types/i18n';

import type { en } from './en';

export const it: TranslatedMessages<typeof en> = {
  title: 'Chiedi all’IA',
  description: 'Sui tuoi corsi e obiettivi',
  emptyTitle: 'Chiedi del tuo apprendimento',
  emptyDescription: 'Chiedi dei tuoi corsi, delle prossime scadenze o di come raggiungere l’obiettivo settimanale.',
  placeholder: 'Fai una domanda',
  inputLabel: 'Domanda per l’assistente',
  send: 'Invia',
  stop: 'Interrompi risposta',
  stopped: 'La risposta si è interrotta. Chiedi di nuovo.',
  requestFailed: 'L’assistente non ha risposto',
  capReachedTitle: 'Nessuna domanda rimasta questo mese',
  capReachedDescription: 'La tua organizzazione stabilisce quante domande può fare ogni studente.',
  poolExhaustedTitle: 'L’assistente non è disponibile',
  poolExhaustedDescription: 'La tua organizzazione ha esaurito la quota di IA di questo mese.',
  disabledTitle: 'L’assistente è disattivato',
  disabledDescription: 'La tua organizzazione non ha attivato il tutor IA.',
  notConfiguredTitle: 'L’assistente non è disponibile',
  notConfiguredDescription: 'Su questo server non è configurato alcun fornitore di IA.',
  noCoursesTitle: 'Iscriviti prima a un corso',
  noCoursesDescription: 'L’assistente risponde a domande sui corsi a cui sei iscritto.',
  sheetTitle: 'ClassroomIO AI',
  greeting:
    'Ciao {name}, sono il tuo assistente di apprendimento. Chiedimi dei tuoi corsi, delle lezioni dal vivo o dei tuoi obiettivi.',
  greetingNoName:
    'Ciao, sono il tuo assistente di apprendimento. Chiedimi dei tuoi corsi, delle lezioni dal vivo o dei tuoi obiettivi.',
  promptNext: 'Cosa dovrei studiare adesso?',
  promptLiveClass: 'Quando è la mia prossima lezione dal vivo?',
  promptStreak: 'Come sta andando la mia serie?',
  promptProgress: 'Riassumi i miei progressi',
  placeholderAnything: 'Chiedi qualsiasi cosa',
  descriptionTutor: 'Sui tuoi studenti e corsi',
  descriptionAdmin: 'Sulla tua accademia e il tuo team',
  greetingTutor: 'Ciao {name}, sono il tuo assistente didattico. Chiedimi dei tuoi studenti, corsi e consegne.',
  greetingTutorNoName: 'Ciao, sono il tuo assistente didattico. Chiedimi dei tuoi studenti, corsi e consegne.',
  greetingAdmin:
    'Ciao {name}, sono l’assistente della tua accademia. Chiedimi di studenti, corsi, il tuo team o questo mese.',
  greetingAdminNoName:
    'Ciao, sono l’assistente della tua accademia. Chiedimi di studenti, corsi, il tuo team o questo mese.',
  promptNudge: 'Chi ha bisogno di un promemoria questa settimana?',
  promptLowestCompletion: 'Quale corso ha il completamento più basso?',
  promptSubmissions: 'Riassumi le consegne recenti',
  promptAnnouncement: 'Scrivi la bozza di un annuncio',
  promptLearnersOverall: 'Come vanno gli studenti nel complesso?',
  promptFastestGrowing: 'Quale corso cresce più velocemente?',
  promptTeam: 'Chi fa parte del mio team?',
  promptMonth: 'Riassumi questo mese'
};
