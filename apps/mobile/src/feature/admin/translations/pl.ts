import type { TranslatedMessages } from '@/feature/i18n/types/i18n';

import type { en } from './en';

export const pl: TranslatedMessages<typeof en> = {
  newThisMonth: {
    one: '+{count} w tym miesiącu',
    few: '+{count} w tym miesiącu',
    many: '+{count} w tym miesiącu',
    other: '+{count} w tym miesiącu'
  },
  activeThisWeek: 'Aktywni w tym tygodniu',
  completion: 'Ukończenie',
  certificates: 'Certyfikaty',
  learnerTrendA11y: 'Uczniowie w ostatnich 30 dniach',
  courses: 'Kursy',
  draftCount: { one: '{count} szkic', few: '{count} szkice', many: '{count} szkiców', other: '{count} szkicu' },
  tutors: 'Tutorzy',
  seatsLeft: 'Wolne miejsca',
  loginDayA11y: '{day}: {count}',
  needsAttention: 'Wymaga Twojej uwagi',
  nothingNeedsAttention: 'Brak szkiców kursów do opublikowania.',
  planUsage: 'Wykorzystanie planu',
  topCourses: 'Najpopularniejsze kursy',
  seeAll: 'Zobacz wszystkie',
  noCourses: 'Brak opublikowanych kursów.',
  tutorActivity: 'Aktywność tutorów',
  noTutors: 'Brak tutorów.',
  seeAllCount: 'Zobacz wszystkie ({count})',
  peopleFootnote: 'Role i rozliczenia zarządzasz w przeglądarce.',
  add: 'Dodaj',
  addPeople: 'Dodaj osoby',
  emailsLabel: 'Adresy e-mail',
  emailsPlaceholder: 'imie@przyklad.pl',
  invalidEmails: {
    one: '{count} adres jest nieprawidłowy: {emails}',
    few: '{count} adresy są nieprawidłowe: {emails}',
    many: '{count} adresów jest nieprawidłowych: {emails}',
    other: '{count} adresu jest nieprawidłowe: {emails}'
  },
  sendInvites: 'Wyślij zaproszenia',
  copyLinkStudent: 'Kopiuj link zaproszenia dla uczniów',
  copyLinkTutor: 'Kopiuj link zaproszenia dla tutorów',
  linkCopied: 'Skopiowano link zaproszenia',
  linkCopiedDescription: 'Każdy, kto ma ten link, może dołączyć z tą rolą.',
  linkTurnedOff: 'Ten link zaproszenia jest wyłączony',
  linkTurnedOffDescription: 'Włącz go w ustawieniach organizacji w przeglądarce.',
  linkFailed: 'Nie udało się wczytać linku zaproszenia',
  studentLimitReached: 'Osiągnięto limit uczniów',
  studentLimitDescription: 'Twój plan pozwala na {limit} uczniów. Zmień plan w przeglądarce, aby zaprosić więcej osób.',
  seatsRemaining: {
    one: 'Zostało {formatted} miejsce dla ucznia w planie.',
    few: 'Zostały {formatted} miejsca dla uczniów w planie.',
    many: 'Zostało {formatted} miejsc dla uczniów w planie.',
    other: 'Zostało {formatted} miejsca dla uczniów w planie.'
  },
  studentsInvited: {
    one: 'Zaproszono {count} ucznia',
    few: 'Zaproszono {count} uczniów',
    many: 'Zaproszono {count} uczniów',
    other: 'Zaproszono {count} ucznia'
  },
  noStudentsInvited: 'Nie zaproszono nowych uczniów',
  importSkipped: {
    one: 'Pominięto {count}: już jest członkiem lub w zespole',
    few: 'Pominięto {count}: już są członkami lub w zespole',
    many: 'Pominięto {count}: już są członkami lub w zespole',
    other: 'Pominięto {count}: już są członkami lub w zespole'
  },
  importOverLimit: {
    one: 'Nie dodano {count}: osiągnięto limit uczniów',
    few: 'Nie dodano {count}: osiągnięto limit uczniów',
    many: 'Nie dodano {count}: osiągnięto limit uczniów',
    other: 'Nie dodano {count}: osiągnięto limit uczniów'
  },
  teamInvitesSent: {
    one: 'Wysłano {count} zaproszenie',
    few: 'Wysłano {count} zaproszenia',
    many: 'Wysłano {count} zaproszeń',
    other: 'Wysłano {count} zaproszenia'
  },
  teamInvitesFailed: {
    one: 'Nie wysłano {count} zaproszenia: {emails}',
    few: 'Nie wysłano {count} zaproszeń: {emails}',
    many: 'Nie wysłano {count} zaproszeń: {emails}',
    other: 'Nie wysłano {count} zaproszenia: {emails}'
  },
  alreadyOnTeam: 'Już w zespole: {emails}. Usuń te adresy, aby wysłać pozostałe.',
  confirmStudentsTitle: {
    one: 'Zaprosić tego ucznia do zespołu?',
    few: 'Zaprosić tych uczniów do zespołu?',
    many: 'Zaprosić tych uczniów do zespołu?',
    other: 'Zaprosić tych uczniów do zespołu?'
  },
  confirmStudentsBody: {
    one: 'Ta osoba jest już uczniem w tej organizacji: {emails}. Czy wysłać zaproszenie z rolą {role}? Rola zmieni się dopiero po zaakceptowaniu zaproszenia.',
    few: 'Te osoby są już uczniami w tej organizacji: {emails}. Czy wysłać im zaproszenie z rolą {role}? Ich role zmienią się dopiero po zaakceptowaniu zaproszenia.',
    many: 'Te osoby są już uczniami w tej organizacji: {emails}. Czy wysłać im zaproszenie z rolą {role}? Ich role zmienią się dopiero po zaakceptowaniu zaproszenia.',
    other:
      'Te osoby są już uczniami w tej organizacji: {emails}. Czy wysłać im zaproszenie z rolą {role}? Ich role zmienią się dopiero po zaakceptowaniu zaproszenia.'
  },
  sendInvitation: 'Wyślij zaproszenie',
  last30Days: 'Ostatnie 30 dni',
  learnerTotal: {
    one: '{formatted} uczeń',
    few: '{formatted} uczniów',
    many: '{formatted} uczniów',
    other: '{formatted} ucznia'
  },
  acrossOrg: 'w {org}',
  seatsOf: 'z {limit} w Twoim planie',
  tutorNameAndMore: {
    one: '{name} i {count} inny',
    few: '{name} i {count} innych',
    many: '{name} i {count} innych',
    other: '{name} i {count} innych'
  },
  tutorActive: 'Aktywny',
  weeklyActivity: 'Aktywność w tygodniu',
  studentLogins: 'Logowania uczniów',
  draftCourses: {
    one: '{count} szkic kursu',
    few: '{count} szkice kursów',
    many: '{count} szkiców kursów',
    other: '{count} szkicu kursów'
  },
  draftCoursesDetail: '{titles} · opublikuj w przeglądarce',
  learnerSeats: 'Miejsca dla uczniów',
  seatsUsed: 'Wykorzystano {used} z {limit}',
  seatsLeftCount: {
    one: 'Zostało {formatted} miejsce',
    few: 'Zostały {formatted} miejsca',
    many: 'Zostało {formatted} miejsc',
    other: 'Zostało {formatted} miejsca'
  },
  groupHeading: '{label} · {count}',
  inviteInstructionsStudent:
    'Wpisz jeden adres e-mail w wierszu. Osoby otrzymają zaproszenie do dołączenia jako uczniowie.',
  inviteInstructionsTutor: 'Wpisz jeden adres e-mail w wierszu. Osoby otrzymają zaproszenie do dołączenia jako tutorzy.'
};
