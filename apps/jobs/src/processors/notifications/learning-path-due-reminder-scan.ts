import { runLearningPathDueReminderScan } from '@cio/core/services/learning-path/due-reminders';

import { log } from '../../utils/logger';

/** Sends learning-path course due-soon and overdue reminders that are due now. */
export async function processLearningPathDueReminderScan() {
  const result = await runLearningPathDueReminderScan();
  log.info('learning-path-due-reminder-scan-complete', { ...result });

  return result;
}
