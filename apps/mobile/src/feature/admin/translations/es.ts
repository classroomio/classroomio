import type { TranslatedMessages } from '@/feature/i18n/types/i18n';

import type { en } from './en';

export const es: TranslatedMessages<typeof en> = {
  newThisMonth: { one: '+{count} este mes', other: '+{count} este mes' },
  activeThisWeek: 'Activos esta semana',
  completion: 'Finalización',
  certificates: 'Certificados',
  learnerTrendA11y: 'Estudiantes en los últimos 30 días',
  courses: 'Cursos',
  draftCount: { one: '{count} borrador', other: '{count} borradores' },
  tutors: 'Tutores',
  seatsLeft: 'Plazas libres',
  loginDayA11y: '{day}: {count}',
  needsAttention: 'Requiere tu atención',
  nothingNeedsAttention: 'No hay cursos en borrador pendientes.',
  planUsage: 'Uso del plan',
  topCourses: 'Cursos principales',
  seeAll: 'Ver todo',
  noCourses: 'Aún no hay cursos publicados.',
  tutorActivity: 'Actividad de los tutores',
  noTutors: 'Aún no hay tutores.',
  seeAllCount: 'Ver los {count}',
  peopleFootnote: 'Los roles y la facturación se gestionan en la web.',
  add: 'Añadir',
  addPeople: 'Añadir personas',
  emailsLabel: 'Direcciones de correo',
  emailsPlaceholder: 'nombre@ejemplo.com',
  invalidEmails: {
    one: '{count} dirección no es válida: {emails}',
    other: '{count} direcciones no son válidas: {emails}'
  },
  sendInvites: 'Enviar invitaciones',
  copyLinkStudent: 'Copiar enlace de invitación para estudiantes',
  copyLinkTutor: 'Copiar enlace de invitación para tutores',
  linkCopied: 'Enlace de invitación copiado',
  linkCopiedDescription: 'Cualquiera con este enlace puede unirse con este rol.',
  linkTurnedOff: 'Este enlace de invitación está desactivado',
  linkTurnedOffDescription: 'Actívalo en la configuración de la organización en la web.',
  linkFailed: 'El enlace de invitación no se cargó',
  studentLimitReached: 'Límite de estudiantes alcanzado',
  studentLimitDescription: 'Tu plan permite {limit} estudiantes. Cambia tu plan en la web para invitar a más.',
  seatsRemaining: {
    one: 'Queda {formatted} plaza de estudiante en tu plan.',
    other: 'Quedan {formatted} plazas de estudiante en tu plan.'
  },
  studentsInvited: { one: '{count} estudiante invitado', other: '{count} estudiantes invitados' },
  noStudentsInvited: 'No se invitó a nuevos estudiantes',
  importSkipped: {
    one: '{count} omitido: ya es miembro o está en el equipo',
    other: '{count} omitidos: ya son miembros o están en el equipo'
  },
  importOverLimit: {
    one: '{count} no añadido: límite de estudiantes alcanzado',
    other: '{count} no añadidos: límite de estudiantes alcanzado'
  },
  teamInvitesSent: { one: '{count} invitación enviada', other: '{count} invitaciones enviadas' },
  teamInvitesFailed: {
    one: '{count} invitación no se envió: {emails}',
    other: '{count} invitaciones no se enviaron: {emails}'
  },
  alreadyOnTeam: 'Ya están en el equipo: {emails}. Quítalos para enviar el resto.',
  confirmStudentsTitle: {
    one: '¿Invitar a este estudiante al equipo?',
    other: '¿Invitar a estos estudiantes al equipo?'
  },
  confirmStudentsBody: {
    one: 'Esta persona ya es estudiante de esta organización: {emails}. ¿Quieres enviarle una invitación para que sea {role}? Su rol solo cambiará cuando acepte.',
    other:
      'Estas personas ya son estudiantes de esta organización: {emails}. ¿Quieres enviarles una invitación para que sean {role}? Sus roles solo cambiarán cuando acepten.'
  },
  sendInvitation: 'Enviar invitación',
  last30Days: 'Últimos 30 días',
  learnerTotal: { one: '{formatted} estudiante', other: '{formatted} estudiantes' },
  acrossOrg: 'en {org}',
  seatsOf: 'de {limit} en tu plan',
  tutorNameAndMore: { one: '{name} y {count} más', other: '{name} y {count} más' },
  tutorActive: 'Activo',
  weeklyActivity: 'Actividad semanal',
  studentLogins: 'Inicios de sesión de estudiantes',
  draftCourses: { one: '{count} curso en borrador', other: '{count} cursos en borrador' },
  draftCoursesDetail: '{titles} · publica en la web',
  learnerSeats: 'Plazas de estudiantes',
  seatsUsed: '{used} de {limit} usadas',
  seatsLeftCount: { one: 'Queda {formatted} plaza', other: 'Quedan {formatted} plazas' },
  groupHeading: '{label} · {count}',
  inviteInstructionsStudent:
    'Escribe un correo electrónico por línea. Recibirán una invitación para unirse como estudiantes.',
  inviteInstructionsTutor: 'Escribe un correo electrónico por línea. Recibirán una invitación para unirse como tutores.'
};
