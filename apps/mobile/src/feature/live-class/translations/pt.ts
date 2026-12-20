import type { TranslatedMessages } from '@/feature/i18n/types/i18n';

import type { en } from './en';

export const pt: TranslatedMessages<typeof en> = {
  upcomingTitle: 'Próximas aulas ao vivo',
  liveNow: 'Ao vivo agora',
  timeRange: '{day}, {start}–{end}',
  timeAt: '{day}, {start}',
  courseWithHost: '{course} · {host}',
  register: 'Inscrever-se',
  registered: 'Inscrito',
  cancelRegistration: 'Cancelar inscrição',
  joinNow: 'Entrar agora',
  addToCalendar: 'Adicionar à agenda',
  paidCourse: 'Inscreva-se no site para participar.',
  registerFailed: 'A inscrição não foi feita',
  unregisterFailed: 'Sua inscrição não foi cancelada',
  calendarFailed: 'A agenda não abriu',
  liveToday: 'Ao vivo hoje',
  registeredHint: 'Mostra opções para adicionar ao calendário ou cancelar',
  openSchedule: 'Abrir agenda',
  today: 'Hoje',
  tomorrow: 'Amanhã',
  nextWeekday: '{day} da próxima semana',
  dayAtTime: '{day} · {time}',
  detailWithLength: '{lead} · {minutes} min',
  cohortGoalDue: 'Prazo da meta da turma · {cohort}',
  scheduleTitle: 'Agenda',
  scheduleOffline: 'Mostrando sua agenda salva. Entrar em uma sessão ao vivo requer conexão.',
  scheduleLoadError: 'Sua agenda não carregou',
  scheduleEmptyTitle: 'Nada agendado',
  scheduleEmptyDescription: 'As aulas ao vivo e os prazos de turma dos seus cursos aparecem com as datas.'
};
