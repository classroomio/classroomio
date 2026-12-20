import type { TranslatedMessages } from '@/feature/i18n/types/i18n';

import type { en } from './en';

export const it: TranslatedMessages<typeof en> = {
  newThisMonth: { one: '+{count} questo mese', other: '+{count} questo mese' },
  activeThisWeek: 'Attivi questa settimana',
  completion: 'Completamento',
  certificates: 'Certificati',
  learnerTrendA11y: 'Studenti negli ultimi 30 giorni',
  courses: 'Corsi',
  draftCount: { one: '{count} bozza', other: '{count} bozze' },
  tutors: 'Tutor',
  seatsLeft: 'Posti rimasti',
  loginDayA11y: '{day}: {count}',
  needsAttention: 'Richiede la tua attenzione',
  nothingNeedsAttention: 'Nessun corso in bozza in attesa.',
  planUsage: 'Utilizzo del piano',
  topCourses: 'Corsi principali',
  seeAll: 'Vedi tutto',
  noCourses: 'Ancora nessun corso pubblicato.',
  tutorActivity: 'Attività dei tutor',
  noTutors: 'Ancora nessun tutor.',
  seeAllCount: 'Vedi tutti e {count}',
  peopleFootnote: 'Ruoli e fatturazione si gestiscono sul web.',
  add: 'Aggiungi',
  addPeople: 'Aggiungi persone',
  emailsLabel: 'Indirizzi email',
  emailsPlaceholder: 'nome@esempio.it',
  invalidEmails: {
    one: '{count} indirizzo non è valido: {emails}',
    other: '{count} indirizzi non sono validi: {emails}'
  },
  sendInvites: 'Invia inviti',
  copyLinkStudent: 'Copia link di invito per studenti',
  copyLinkTutor: 'Copia link di invito per tutor',
  linkCopied: 'Link di invito copiato',
  linkCopiedDescription: 'Chiunque abbia questo link può unirsi con questo ruolo.',
  linkTurnedOff: 'Questo link di invito è disattivato',
  linkTurnedOffDescription: 'Attivalo nelle impostazioni dell’organizzazione sul web.',
  linkFailed: 'Il link di invito non è stato caricato',
  studentLimitReached: 'Limite di studenti raggiunto',
  studentLimitDescription: 'Il tuo piano consente {limit} studenti. Cambia piano sul web per invitarne altri.',
  seatsRemaining: {
    one: 'Resta {formatted} posto studente nel tuo piano.',
    other: 'Restano {formatted} posti studente nel tuo piano.'
  },
  studentsInvited: { one: '{count} studente invitato', other: '{count} studenti invitati' },
  noStudentsInvited: 'Nessun nuovo studente invitato',
  importSkipped: { one: '{count} saltato: già membro o nel team', other: '{count} saltati: già membri o nel team' },
  importOverLimit: {
    one: '{count} non aggiunto: limite di studenti raggiunto',
    other: '{count} non aggiunti: limite di studenti raggiunto'
  },
  teamInvitesSent: { one: '{count} invito inviato', other: '{count} inviti inviati' },
  teamInvitesFailed: {
    one: '{count} invito non è stato inviato: {emails}',
    other: '{count} inviti non sono stati inviati: {emails}'
  },
  alreadyOnTeam: 'Già nel team: {emails}. Rimuovili per inviare gli altri.',
  confirmStudentsTitle: { one: 'Invitare questo studente nel team?', other: 'Invitare questi studenti nel team?' },
  confirmStudentsBody: {
    one: 'Questa persona è già uno studente di questa organizzazione: {emails}. Vuoi inviarle un invito per diventare {role}? Il suo ruolo cambierà solo dopo aver accettato l’invito.',
    other:
      'Queste persone sono già studenti di questa organizzazione: {emails}. Vuoi invitarle come {role}? I loro ruoli cambieranno solo dopo aver accettato l’invito.'
  },
  sendInvitation: 'Invia invito',
  last30Days: 'Ultimi 30 giorni',
  learnerTotal: { one: '{formatted} studente', other: '{formatted} studenti' },
  acrossOrg: 'in {org}',
  seatsOf: 'su {limit} del tuo piano',
  tutorNameAndMore: { one: '{name} e {count} altro', other: '{name} e altri {count}' },
  tutorActive: 'Attivo',
  weeklyActivity: 'Attività settimanale',
  studentLogins: 'Accessi degli studenti',
  draftCourses: { one: '{count} corso in bozza', other: '{count} corsi in bozza' },
  draftCoursesDetail: '{titles} · pubblica sul web',
  learnerSeats: 'Posti studenti',
  seatsUsed: '{used} di {limit} usati',
  seatsLeftCount: { one: '{formatted} posto rimasto', other: '{formatted} posti rimasti' },
  groupHeading: '{label} · {count}',
  inviteInstructionsStudent: 'Inserisci un indirizzo email per riga. Riceveranno un invito a unirsi come studenti.',
  inviteInstructionsTutor: 'Inserisci un indirizzo email per riga. Riceveranno un invito a unirsi come tutor.'
};
