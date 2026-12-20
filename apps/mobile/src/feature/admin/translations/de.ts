import type { TranslatedMessages } from '@/feature/i18n/types/i18n';

import type { en } from './en';

export const de: TranslatedMessages<typeof en> = {
  newThisMonth: { one: '+{count} diesen Monat', other: '+{count} diesen Monat' },
  activeThisWeek: 'Diese Woche aktiv',
  completion: 'Abschluss',
  certificates: 'Zertifikate',
  learnerTrendA11y: 'Lernende in den letzten 30 Tagen',
  courses: 'Kurse',
  draftCount: { one: '{count} Entwurf', other: '{count} Entwürfe' },
  tutors: 'Lehrkräfte',
  seatsLeft: 'Freie Plätze',
  loginDayA11y: '{day}: {count}',
  needsAttention: 'Braucht Ihre Aufmerksamkeit',
  nothingNeedsAttention: 'Keine Kursentwürfe offen.',
  planUsage: 'Tarifnutzung',
  topCourses: 'Beliebteste Kurse',
  seeAll: 'Alle anzeigen',
  noCourses: 'Noch keine veröffentlichten Kurse.',
  tutorActivity: 'Aktivität der Lehrkräfte',
  noTutors: 'Noch keine Lehrkräfte.',
  seeAllCount: 'Alle {count} anzeigen',
  peopleFootnote: 'Rollen und Abrechnung werden im Web verwaltet.',
  add: 'Hinzufügen',
  addPeople: 'Personen hinzufügen',
  emailsLabel: 'E-Mail-Adressen',
  emailsPlaceholder: 'name@beispiel.de',
  invalidEmails: { one: '{count} Adresse ist ungültig: {emails}', other: '{count} Adressen sind ungültig: {emails}' },
  sendInvites: 'Einladungen senden',
  copyLinkStudent: 'Einladungslink für Lernende kopieren',
  copyLinkTutor: 'Einladungslink für Lehrkräfte kopieren',
  linkCopied: 'Einladungslink kopiert',
  linkCopiedDescription: 'Alle mit diesem Link können mit dieser Rolle beitreten.',
  linkTurnedOff: 'Dieser Einladungslink ist deaktiviert',
  linkTurnedOffDescription: 'Aktivieren Sie ihn in den Organisationseinstellungen im Web.',
  linkFailed: 'Der Einladungslink wurde nicht geladen',
  studentLimitReached: 'Grenze für Lernende erreicht',
  studentLimitDescription: 'Ihr Tarif erlaubt {limit} Lernende. Ändern Sie Ihren Tarif im Web, um weitere einzuladen.',
  seatsRemaining: {
    one: 'Noch {formatted} Platz für Lernende in Ihrem Tarif.',
    other: 'Noch {formatted} Plätze für Lernende in Ihrem Tarif.'
  },
  studentsInvited: { one: '{count} Lernende:r eingeladen', other: '{count} Lernende eingeladen' },
  noStudentsInvited: 'Keine neuen Lernenden eingeladen',
  importSkipped: {
    one: '{count} übersprungen: bereits Mitglied oder im Team',
    other: '{count} übersprungen: bereits Mitglieder oder im Team'
  },
  importOverLimit: {
    one: '{count} nicht hinzugefügt: Grenze erreicht',
    other: '{count} nicht hinzugefügt: Grenze erreicht'
  },
  teamInvitesSent: { one: '{count} Einladung gesendet', other: '{count} Einladungen gesendet' },
  teamInvitesFailed: {
    one: '{count} Einladung wurde nicht gesendet: {emails}',
    other: '{count} Einladungen wurden nicht gesendet: {emails}'
  },
  alreadyOnTeam: 'Bereits im Team: {emails}. Entfernen Sie sie, um den Rest zu senden.',
  confirmStudentsTitle: { one: 'Diese Person ins Team einladen?', other: 'Diese Personen ins Team einladen?' },
  confirmStudentsBody: {
    one: 'Diese Person ist bereits Lernende:r in dieser Organisation: {emails}. Möchten Sie sie als {role} einladen? Die Rolle ändert sich erst, wenn sie die Einladung annimmt.',
    other:
      'Diese Personen sind bereits Lernende in dieser Organisation: {emails}. Möchten Sie sie als {role} einladen? Ihre Rollen ändern sich erst, wenn sie die Einladung annehmen.'
  },
  sendInvitation: 'Einladung senden',
  last30Days: 'Letzte 30 Tage',
  learnerTotal: { one: '{formatted} Lernende:r', other: '{formatted} Lernende' },
  acrossOrg: 'in {org}',
  seatsOf: 'von {limit} in Ihrem Tarif',
  tutorNameAndMore: { one: '{name} und {count} weitere', other: '{name} und {count} weitere' },
  tutorActive: 'Aktiv',
  weeklyActivity: 'Wöchentliche Aktivität',
  studentLogins: 'Anmeldungen von Lernenden',
  draftCourses: { one: '{count} Kursentwurf', other: '{count} Kursentwürfe' },
  draftCoursesDetail: '{titles} · im Web veröffentlichen',
  learnerSeats: 'Plätze für Lernende',
  seatsUsed: '{used} von {limit} belegt',
  seatsLeftCount: { one: '{formatted} Platz frei', other: '{formatted} Plätze frei' },
  groupHeading: '{label} · {count}',
  inviteInstructionsStudent:
    'Geben Sie eine E-Mail-Adresse pro Zeile ein. Die Personen erhalten eine Einladung als Lernende.',
  inviteInstructionsTutor:
    'Geben Sie eine E-Mail-Adresse pro Zeile ein. Die Personen erhalten eine Einladung als Lehrkraft.'
};
