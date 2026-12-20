import type { TranslatedMessages } from '@/feature/i18n/types/i18n';

import type { en } from './en';

export const da: TranslatedMessages<typeof en> = {
  newThisMonth: { one: '+{count} denne måned', other: '+{count} denne måned' },
  activeThisWeek: 'Aktive denne uge',
  completion: 'Gennemførelse',
  certificates: 'Certifikater',
  learnerTrendA11y: 'Elever de seneste 30 dage',
  courses: 'Kurser',
  draftCount: { one: '{count} kladde', other: '{count} kladder' },
  tutors: 'Undervisere',
  seatsLeft: 'Pladser tilbage',
  loginDayA11y: '{day}: {count}',
  needsAttention: 'Kræver din opmærksomhed',
  nothingNeedsAttention: 'Ingen kladdekurser venter.',
  planUsage: 'Abonnementsforbrug',
  topCourses: 'Mest populære kurser',
  seeAll: 'Se alle',
  noCourses: 'Ingen udgivne kurser endnu.',
  tutorActivity: 'Underviseraktivitet',
  noTutors: 'Ingen undervisere endnu.',
  seeAllCount: 'Se alle {count}',
  peopleFootnote: 'Roller og fakturering administreres på nettet.',
  add: 'Tilføj',
  addPeople: 'Tilføj personer',
  emailsLabel: 'E-mailadresser',
  emailsPlaceholder: 'navn@eksempel.dk',
  invalidEmails: { one: '{count} adresse er ugyldig: {emails}', other: '{count} adresser er ugyldige: {emails}' },
  sendInvites: 'Send invitationer',
  copyLinkStudent: 'Kopiér invitationslink for elever',
  copyLinkTutor: 'Kopiér invitationslink for undervisere',
  linkCopied: 'Invitationslink kopieret',
  linkCopiedDescription: 'Alle med linket kan deltage med denne rolle.',
  linkTurnedOff: 'Dette invitationslink er slået fra',
  linkTurnedOffDescription: 'Slå det til i organisationsindstillingerne på nettet.',
  linkFailed: 'Invitationslinket blev ikke indlæst',
  studentLimitReached: 'Elevgrænsen er nået',
  studentLimitDescription: 'Dit abonnement tillader {limit} elever. Skift abonnement på nettet for at invitere flere.',
  seatsRemaining: {
    one: '{formatted} elevplads tilbage i dit abonnement.',
    other: '{formatted} elevpladser tilbage i dit abonnement.'
  },
  studentsInvited: { one: '{count} elev inviteret', other: '{count} elever inviteret' },
  noStudentsInvited: 'Ingen nye elever inviteret',
  importSkipped: {
    one: '{count} sprunget over: allerede medlem eller på teamet',
    other: '{count} sprunget over: allerede medlemmer eller på teamet'
  },
  importOverLimit: {
    one: '{count} ikke tilføjet: elevgrænsen er nået',
    other: '{count} ikke tilføjet: elevgrænsen er nået'
  },
  teamInvitesSent: { one: '{count} invitation sendt', other: '{count} invitationer sendt' },
  teamInvitesFailed: {
    one: '{count} invitation blev ikke sendt: {emails}',
    other: '{count} invitationer blev ikke sendt: {emails}'
  },
  alreadyOnTeam: 'Allerede på teamet: {emails}. Fjern dem for at sende resten.',
  confirmStudentsTitle: { one: 'Inviter denne elev til teamet?', other: 'Inviter disse elever til teamet?' },
  confirmStudentsBody: {
    one: 'Denne person er allerede elev i denne organisation: {emails}. Vil du sende en invitation, så personen bliver {role}? Rollen ændres først, når invitationen accepteres.',
    other:
      'Disse personer er allerede elever i denne organisation: {emails}. Vil du invitere dem som {role}? Deres roller ændres først, når de accepterer invitationen.'
  },
  sendInvitation: 'Send invitation',
  last30Days: 'Seneste 30 dage',
  learnerTotal: { one: '{formatted} elev', other: '{formatted} elever' },
  acrossOrg: 'i {org}',
  seatsOf: 'af {limit} i dit abonnement',
  tutorNameAndMore: { one: '{name} og {count} mere', other: '{name} og {count} mere' },
  tutorActive: 'Aktiv',
  weeklyActivity: 'Ugentlig aktivitet',
  studentLogins: 'Elevlogins',
  draftCourses: { one: '{count} kladdekursus', other: '{count} kladdekurser' },
  draftCoursesDetail: '{titles} · udgiv på nettet',
  learnerSeats: 'Elevpladser',
  seatsUsed: '{used} af {limit} brugt',
  seatsLeftCount: { one: '{formatted} plads tilbage', other: '{formatted} pladser tilbage' },
  groupHeading: '{label} · {count}',
  inviteInstructionsStudent: 'Skriv én e-mailadresse pr. linje. De får en invitation til at blive elev.',
  inviteInstructionsTutor: 'Skriv én e-mailadresse pr. linje. De får en invitation til at blive underviser.'
};
