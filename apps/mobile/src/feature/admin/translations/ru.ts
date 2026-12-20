import type { TranslatedMessages } from '@/feature/i18n/types/i18n';

import type { en } from './en';

export const ru: TranslatedMessages<typeof en> = {
  newThisMonth: {
    one: '+{count} в этом месяце',
    few: '+{count} в этом месяце',
    many: '+{count} в этом месяце',
    other: '+{count} в этом месяце'
  },
  activeThisWeek: 'Активны на этой неделе',
  completion: 'Завершение',
  certificates: 'Сертификаты',
  learnerTrendA11y: 'Учащиеся за последние 30 дней',
  courses: 'Курсы',
  draftCount: {
    one: '{count} черновик',
    few: '{count} черновика',
    many: '{count} черновиков',
    other: '{count} черновика'
  },
  tutors: 'Преподаватели',
  seatsLeft: 'Осталось мест',
  loginDayA11y: '{day}: {count}',
  needsAttention: 'Требует внимания',
  nothingNeedsAttention: 'Нет черновиков курсов.',
  planUsage: 'Использование тарифа',
  topCourses: 'Популярные курсы',
  seeAll: 'Все',
  noCourses: 'Опубликованных курсов пока нет.',
  tutorActivity: 'Активность преподавателей',
  noTutors: 'Преподавателей пока нет.',
  seeAllCount: 'Показать все ({count})',
  peopleFootnote: 'Роли и оплата настраиваются в веб-версии.',
  add: 'Добавить',
  addPeople: 'Добавить людей',
  emailsLabel: 'Адреса электронной почты',
  emailsPlaceholder: 'imya@primer.ru',
  invalidEmails: {
    one: '{count} адрес недействителен: {emails}',
    few: '{count} адреса недействительны: {emails}',
    many: '{count} адресов недействительны: {emails}',
    other: '{count} адреса недействительны: {emails}'
  },
  sendInvites: 'Отправить приглашения',
  copyLinkStudent: 'Копировать ссылку-приглашение для учащихся',
  copyLinkTutor: 'Копировать ссылку-приглашение для преподавателей',
  linkCopied: 'Ссылка-приглашение скопирована',
  linkCopiedDescription: 'Любой, у кого есть ссылка, сможет присоединиться с этой ролью.',
  linkTurnedOff: 'Эта ссылка-приглашение отключена',
  linkTurnedOffDescription: 'Включите её в настройках организации в веб-версии.',
  linkFailed: 'Не удалось загрузить ссылку-приглашение',
  studentLimitReached: 'Достигнут лимит учащихся',
  studentLimitDescription: 'Ваш тариф допускает {limit} учащихся. Чтобы пригласить больше, смените тариф в веб-версии.',
  seatsRemaining: {
    one: 'В тарифе осталось {formatted} место для учащихся.',
    few: 'В тарифе осталось {formatted} места для учащихся.',
    many: 'В тарифе осталось {formatted} мест для учащихся.',
    other: 'В тарифе осталось {formatted} места для учащихся.'
  },
  studentsInvited: {
    one: 'Приглашён {count} учащийся',
    few: 'Приглашено {count} учащихся',
    many: 'Приглашено {count} учащихся',
    other: 'Приглашено {count} учащегося'
  },
  noStudentsInvited: 'Новые учащиеся не приглашены',
  importSkipped: {
    one: 'Пропущен {count}: уже участник или в команде',
    few: 'Пропущено {count}: уже участники или в команде',
    many: 'Пропущено {count}: уже участники или в команде',
    other: 'Пропущено {count}: уже участники или в команде'
  },
  importOverLimit: {
    one: 'Не добавлен {count}: достигнут лимит учащихся',
    few: 'Не добавлено {count}: достигнут лимит учащихся',
    many: 'Не добавлено {count}: достигнут лимит учащихся',
    other: 'Не добавлено {count}: достигнут лимит учащихся'
  },
  teamInvitesSent: {
    one: 'Отправлено {count} приглашение',
    few: 'Отправлено {count} приглашения',
    many: 'Отправлено {count} приглашений',
    other: 'Отправлено {count} приглашения'
  },
  teamInvitesFailed: {
    one: 'Не отправлено {count} приглашение: {emails}',
    few: 'Не отправлено {count} приглашения: {emails}',
    many: 'Не отправлено {count} приглашений: {emails}',
    other: 'Не отправлено {count} приглашения: {emails}'
  },
  alreadyOnTeam: 'Уже в команде: {emails}. Удалите эти адреса, чтобы отправить остальные.',
  confirmStudentsTitle: {
    one: 'Пригласить этого учащегося в команду?',
    few: 'Пригласить этих учащихся в команду?',
    many: 'Пригласить этих учащихся в команду?',
    other: 'Пригласить этих учащихся в команду?'
  },
  confirmStudentsBody: {
    one: 'Этот человек уже является учащимся организации: {emails}. Отправить приглашение с ролью {role}? Роль изменится только после принятия приглашения.',
    few: 'Эти люди уже являются учащимися организации: {emails}. Отправить им приглашение с ролью {role}? Их роли изменятся только после принятия приглашения.',
    many: 'Эти люди уже являются учащимися организации: {emails}. Отправить им приглашение с ролью {role}? Их роли изменятся только после принятия приглашения.',
    other:
      'Эти люди уже являются учащимися организации: {emails}. Отправить им приглашение с ролью {role}? Их роли изменятся только после принятия приглашения.'
  },
  sendInvitation: 'Отправить приглашение',
  last30Days: 'Последние 30 дней',
  learnerTotal: {
    one: '{formatted} учащийся',
    few: '{formatted} учащихся',
    many: '{formatted} учащихся',
    other: '{formatted} учащегося'
  },
  acrossOrg: 'в {org}',
  seatsOf: 'из {limit} по тарифу',
  tutorNameAndMore: {
    one: '{name} и ещё {count}',
    few: '{name} и ещё {count}',
    many: '{name} и ещё {count}',
    other: '{name} и ещё {count}'
  },
  tutorActive: 'Активен',
  weeklyActivity: 'Активность за неделю',
  studentLogins: 'Входы учащихся',
  draftCourses: {
    one: '{count} черновик курса',
    few: '{count} черновика курсов',
    many: '{count} черновиков курсов',
    other: '{count} черновика курсов'
  },
  draftCoursesDetail: '{titles} · опубликуйте в веб-версии',
  learnerSeats: 'Места для учащихся',
  seatsUsed: 'Занято {used} из {limit}',
  seatsLeftCount: {
    one: 'Осталось {formatted} место',
    few: 'Осталось {formatted} места',
    many: 'Осталось {formatted} мест',
    other: 'Осталось {formatted} места'
  },
  groupHeading: '{label} · {count}',
  inviteInstructionsStudent:
    'Укажите по одному адресу электронной почты в строке. Каждый получит приглашение присоединиться как учащийся.',
  inviteInstructionsTutor:
    'Укажите по одному адресу электронной почты в строке. Каждый получит приглашение присоединиться как преподаватель.'
};
