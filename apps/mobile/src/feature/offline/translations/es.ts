import type { TranslatedMessages } from '@/feature/i18n/types/i18n';

import type { en } from './en';

export const es: TranslatedMessages<typeof en> = {
  offline: 'Sin conexión',
  youAreOffline: 'No tienes conexión',
  syncsOnReconnect: 'Tu progreso se sincroniza al volver a conectarte',
  changesWaiting: {
    one: '{count} cambio pendiente de sincronizar',
    other: '{count} cambios pendientes de sincronizar'
  },
  changesWaitingSentence: {
    one: '{count} cambio pendiente de sincronizar.',
    other: '{count} cambios pendientes de sincronizar.'
  },
  changesWillSync: {
    one: '{count} cambio se sincronizará al volver a conectarte.',
    other: '{count} cambios se sincronizarán al volver a conectarte.'
  },
  allSynced: 'Todo lo registrado en este dispositivo está sincronizado.',
  synced: 'Sincronizado',
  syncing: 'Sincronizando',
  waitingToSync: 'Pendiente de sincronizar',
  retryingAttempt: 'Reintentando automáticamente · intento {attempt}',
  notAccepted: 'No aceptado',
  notAcceptedReason: 'No aceptado: {reason}',
  lessonCompleted: 'Lección completada',
  videoProgressAt: 'Progreso del video en {position}',
  videoProgress: 'Progreso del video',
  updateCount: { one: '{count} actualización', other: '{count} actualizaciones' },
  retry: 'Reintentar',
  syncTitle: 'Sincronización',
  syncNow: 'Sincronizar ahora',
  signInToSave: 'Vuelve a iniciar sesión para guardar tu progreso.',
  staffOfflineTitle: 'No tienes conexión',
  staffOfflineDescription:
    'La calificación, la asistencia y los datos de estudiantes necesitan conexión. La app se abre de nuevo cuando vuelvas a tener conexión.',
  adminOfflineDescription:
    'Las estadísticas de la organización, las personas y las invitaciones necesitan conexión. La app se abrirá de nuevo cuando vuelvas a estar en línea.',
  stillOffline: 'Sigues sin conexión',
  stillOfflineDescription: 'Revisa el wifi o los datos móviles e inténtalo de nuevo.'
};
