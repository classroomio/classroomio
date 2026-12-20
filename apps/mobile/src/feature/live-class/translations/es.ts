import type { TranslatedMessages } from '@/feature/i18n/types/i18n';

import type { en } from './en';

export const es: TranslatedMessages<typeof en> = {
  upcomingTitle: 'Próximas clases en directo',
  liveNow: 'En directo ahora',
  timeRange: '{day}, {start}–{end}',
  timeAt: '{day}, {start}',
  courseWithHost: '{course} · {host}',
  register: 'Inscribirse',
  registered: 'Inscrito',
  cancelRegistration: 'Cancelar inscripción',
  joinNow: 'Unirse ahora',
  addToCalendar: 'Añadir al calendario',
  paidCourse: 'Inscríbete en el sitio web para asistir.',
  registerFailed: 'No se completó la inscripción',
  unregisterFailed: 'No se canceló tu inscripción',
  calendarFailed: 'El calendario no se abrió',
  liveToday: 'En vivo hoy',
  registeredHint: 'Muestra opciones para añadirla a tu calendario o cancelar',
  openSchedule: 'Abrir horario',
  today: 'Hoy',
  tomorrow: 'Mañana',
  nextWeekday: 'El próximo {day}',
  dayAtTime: '{day} · {time}',
  detailWithLength: '{lead} · {minutes} min',
  cohortGoalDue: 'Vence el objetivo de la cohorte · {cohort}',
  scheduleTitle: 'Horario',
  scheduleOffline: 'Se muestra tu horario guardado. Para unirte a una sesión en vivo necesitas conexión.',
  scheduleLoadError: 'Tu horario no se cargó',
  scheduleEmptyTitle: 'No hay nada programado',
  scheduleEmptyDescription: 'Las clases en vivo y las fechas límite de cohorte de tus cursos aparecen con sus fechas.'
};
