import type { TranslatedMessages } from '@/feature/i18n/types/i18n';

import type { en } from './en';

export const ru: TranslatedMessages<typeof en> = {
  name: 'Имя',
  notSet: 'Не указано',
  email: 'Эл. почта',
  theme: 'Тема',
  themeSystem: 'Системная',
  themeLight: 'Светлая',
  themeDark: 'Тёмная',
  language: 'Язык',
  languageSystem: 'Системный',
  languageSystemDescription: 'Как на устройстве',
  languageNotSaved: 'Язык не сохранён в аккаунте',
  server: 'Сервер',
  serverDescription: 'Чтобы подключиться к другому серверу, выйдите из аккаунта.',
  videoQuality: 'Качество трансляции',
  videoQualityAuto: 'Автоматически',
  videoQualityAutoDescription: 'Лучшее качество, которое позволяет подключение',
  videoQualityStandard: 'До 720p',
  videoQualityStandardDescription: 'Расходует меньше мобильного трафика',
  videoQualityDataSaver: 'Экономия трафика',
  videoQualityDataSaverDescription: 'До 480p, расходует меньше всего мобильного трафика',
  videoQualityFooter:
    'Задаёт максимальное разрешение видео, которые транслирует ваша организация. Не влияет на загруженные уроки и видео с YouTube или Vimeo.',
  deleteAccount: 'Удалить аккаунт',
  deleteAccountDescription: 'Открывает настройки аккаунта в браузере'
};
