import type { TranslatedMessages } from '@/feature/i18n/types/i18n';

import type { en } from './en';

export const pt: TranslatedMessages<typeof en> = {
  newThisMonth: { one: '+{count} este mês', other: '+{count} este mês' },
  activeThisWeek: 'Ativos nesta semana',
  completion: 'Conclusão',
  certificates: 'Certificados',
  learnerTrendA11y: 'Alunos nos últimos 30 dias',
  courses: 'Cursos',
  draftCount: { one: '{count} rascunho', other: '{count} rascunhos' },
  tutors: 'Tutores',
  seatsLeft: 'Vagas restantes',
  loginDayA11y: '{day}: {count}',
  needsAttention: 'Precisa da sua atenção',
  nothingNeedsAttention: 'Nenhum curso em rascunho pendente.',
  planUsage: 'Uso do plano',
  topCourses: 'Principais cursos',
  seeAll: 'Ver tudo',
  noCourses: 'Nenhum curso publicado ainda.',
  tutorActivity: 'Atividade dos tutores',
  noTutors: 'Nenhum tutor ainda.',
  seeAllCount: 'Ver todos os {count}',
  peopleFootnote: 'Funções e cobrança são gerenciadas na web.',
  add: 'Adicionar',
  addPeople: 'Adicionar pessoas',
  emailsLabel: 'Endereços de e-mail',
  emailsPlaceholder: 'nome@exemplo.com',
  invalidEmails: {
    one: '{count} endereço não é válido: {emails}',
    other: '{count} endereços não são válidos: {emails}'
  },
  sendInvites: 'Enviar convites',
  copyLinkStudent: 'Copiar link de convite para alunos',
  copyLinkTutor: 'Copiar link de convite para tutores',
  linkCopied: 'Link de convite copiado',
  linkCopiedDescription: 'Qualquer pessoa com este link pode entrar com esta função.',
  linkTurnedOff: 'Este link de convite está desativado',
  linkTurnedOffDescription: 'Ative-o nas configurações da organização na web.',
  linkFailed: 'O link de convite não carregou',
  studentLimitReached: 'Limite de alunos atingido',
  studentLimitDescription: 'Seu plano permite {limit} alunos. Altere o plano na web para convidar mais.',
  seatsRemaining: {
    one: 'Resta {formatted} vaga de aluno no seu plano.',
    other: 'Restam {formatted} vagas de aluno no seu plano.'
  },
  studentsInvited: { one: '{count} aluno convidado', other: '{count} alunos convidados' },
  noStudentsInvited: 'Nenhum aluno novo convidado',
  importSkipped: {
    one: '{count} ignorado: já é membro ou está na equipe',
    other: '{count} ignorados: já são membros ou estão na equipe'
  },
  importOverLimit: {
    one: '{count} não adicionado: limite de alunos atingido',
    other: '{count} não adicionados: limite de alunos atingido'
  },
  teamInvitesSent: { one: '{count} convite enviado', other: '{count} convites enviados' },
  teamInvitesFailed: {
    one: '{count} convite não foi enviado: {emails}',
    other: '{count} convites não foram enviados: {emails}'
  },
  alreadyOnTeam: 'Já estão na equipe: {emails}. Remova-os para enviar o restante.',
  confirmStudentsTitle: { one: 'Convidar este aluno para a equipe?', other: 'Convidar estes alunos para a equipe?' },
  confirmStudentsBody: {
    one: 'Esta pessoa já é aluno desta organização: {emails}. Deseja enviar um convite para que ela se torne {role}? A função só mudará depois que a pessoa aceitar.',
    other:
      'Estas pessoas já são alunos desta organização: {emails}. Deseja convidá-las como {role}? As funções só mudarão depois que elas aceitarem o convite.'
  },
  sendInvitation: 'Enviar convite',
  last30Days: 'Últimos 30 dias',
  learnerTotal: { one: '{formatted} aluno', other: '{formatted} alunos' },
  acrossOrg: 'em {org}',
  seatsOf: 'de {limit} no seu plano',
  tutorNameAndMore: { one: '{name} e mais {count}', other: '{name} e mais {count}' },
  tutorActive: 'Ativo',
  weeklyActivity: 'Atividade semanal',
  studentLogins: 'Logins de alunos',
  draftCourses: { one: '{count} curso em rascunho', other: '{count} cursos em rascunho' },
  draftCoursesDetail: '{titles} · publique na web',
  learnerSeats: 'Vagas de alunos',
  seatsUsed: '{used} de {limit} usadas',
  seatsLeftCount: { one: '{formatted} vaga restante', other: '{formatted} vagas restantes' },
  groupHeading: '{label} · {count}',
  inviteInstructionsStudent: 'Digite um e-mail por linha. Cada pessoa recebe um convite para entrar como aluno.',
  inviteInstructionsTutor: 'Digite um e-mail por linha. Cada pessoa recebe um convite para entrar como tutor.'
};
