import type { TranslatedMessages } from '@/feature/i18n/types/i18n';

import type { en } from './en';

export const es: TranslatedMessages<typeof en> = {
  name: 'Nombre',
  notSet: 'Sin definir',
  email: 'Correo electrónico',
  theme: 'Tema',
  themeSystem: 'Sistema',
  themeLight: 'Claro',
  themeDark: 'Oscuro',
  language: 'Idioma',
  languageSystem: 'Sistema',
  languageSystemDescription: 'Igual que el idioma del dispositivo',
  languageNotSaved: 'El idioma no se guardó en tu cuenta',
  server: 'Servidor',
  serverDescription: 'Cierra sesión para conectarte a otro servidor.',
  videoQuality: 'Calidad de streaming',
  videoQualityAuto: 'Automática',
  videoQualityAutoDescription: 'La mejor calidad que permite tu conexión',
  videoQualityStandard: 'Hasta 720p',
  videoQualityStandardDescription: 'Usa menos datos móviles',
  videoQualityDataSaver: 'Ahorro de datos',
  videoQualityDataSaverDescription: 'Hasta 480p, usa la menor cantidad de datos móviles',
  videoQualityFooter:
    'Define la resolución máxima de los vídeos que transmite tu organización. No afecta a las lecciones descargadas ni a los vídeos de YouTube o Vimeo.',
  deleteAccount: 'Eliminar cuenta',
  deleteAccountDescription: 'Abre la configuración de tu cuenta en la web'
};
