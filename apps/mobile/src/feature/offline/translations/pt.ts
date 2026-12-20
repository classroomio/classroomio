import type { TranslatedMessages } from '@/feature/i18n/types/i18n';

import type { en } from './en';

export const pt: TranslatedMessages<typeof en> = {
  offline: 'Offline',
  youAreOffline: 'Você está offline',
  syncsOnReconnect: 'O progresso é sincronizado quando você se reconectar',
  changesWaiting: {
    one: '{count} alteração aguardando sincronização',
    other: '{count} alterações aguardando sincronização'
  },
  changesWaitingSentence: {
    one: '{count} alteração aguardando sincronização.',
    other: '{count} alterações aguardando sincronização.'
  },
  changesWillSync: {
    one: '{count} alteração será sincronizada quando você se reconectar.',
    other: '{count} alterações serão sincronizadas quando você se reconectar.'
  },
  allSynced: 'Tudo o que foi registrado neste dispositivo está sincronizado.',
  synced: 'Sincronizado',
  syncing: 'Sincronizando',
  waitingToSync: 'Aguardando sincronização',
  retryingAttempt: 'Tentando novamente · tentativa {attempt}',
  notAccepted: 'Não aceito',
  notAcceptedReason: 'Não aceito: {reason}',
  lessonCompleted: 'Aula concluída',
  videoProgressAt: 'Progresso do vídeo em {position}',
  videoProgress: 'Progresso do vídeo',
  updateCount: { one: '{count} atualização', other: '{count} atualizações' },
  retry: 'Tentar novamente',
  syncTitle: 'Sincronização',
  syncNow: 'Sincronizar agora',
  signInToSave: 'Entre novamente para salvar seu progresso.',
  staffOfflineTitle: 'Você está off-line',
  staffOfflineDescription:
    'Correção, presença e dados de alunos precisam de conexão. O app abre novamente quando você voltar a ficar on-line.',
  adminOfflineDescription:
    'As estatísticas da organização, as pessoas e os convites precisam de conexão. O app abre de novo quando você voltar a ficar on-line.',
  stillOffline: 'Ainda off-line',
  stillOfflineDescription: 'Verifique o Wi-Fi ou os dados móveis e tente de novo.'
};
