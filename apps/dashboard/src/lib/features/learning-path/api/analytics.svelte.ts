import { BaseApiWithErrors, classroomio } from '$lib/utils/services/api';
import { snackbar } from '$features/ui/snackbar/store';
import type { GetPathAnalyticsRequest, LearningPathAnalytics } from '../utils/types';

const DEFAULT_REPORT_FILENAME = 'learning-path-report.csv';

/** The file name from a `Content-Disposition: attachment; filename="..."` header. */
function attachmentFilename(header: string | null): string {
  const match = header?.match(/filename="([^"]+)"/);

  return match?.[1] ?? DEFAULT_REPORT_FILENAME;
}

class PathAnalyticsApi extends BaseApiWithErrors {
  analytics = $state<LearningPathAnalytics | null>(null);
  isLoadingAnalytics = $state(false);
  private requestedPathId: string | null = null;
  private analyticsRequestSeq = 0;

  async getAnalytics(pathId: string) {
    if (this.requestedPathId !== pathId) {
      this.analytics = null;
    }
    this.requestedPathId = pathId;
    const seq = ++this.analyticsRequestSeq;
    this.isLoadingAnalytics = true;

    try {
      await this.execute<GetPathAnalyticsRequest>({
        requestFn: () =>
          classroomio['learning-path'][':pathId']['analytics'].$get({
            param: { pathId }
          }),
        logContext: 'getting path analytics',
        onSuccess: (result) => {
          if (this.requestedPathId === pathId && seq === this.analyticsRequestSeq) {
            this.analytics = result.data;
          }
        }
      });
    } finally {
      if (this.requestedPathId === pathId && seq === this.analyticsRequestSeq) {
        this.isLoadingAnalytics = false;
      }
    }
  }

  isExportingReport = $state(false);

  /** Downloads the path report (one row per student and course) as CSV. */
  async exportReport(pathId: string): Promise<void> {
    if (this.isExportingReport) return;

    this.isExportingReport = true;
    try {
      const response = await classroomio['learning-path'][':pathId']['report']['export'].$get({ param: { pathId } });
      if (!response.ok) {
        throw new Error(`Report export failed: ${response.status}`);
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = attachmentFilename(response.headers.get('Content-Disposition'));
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Error exporting learning path report:', error);
      snackbar.error('learningPath.analytics.export_failed');
    } finally {
      this.isExportingReport = false;
    }
  }
}

export const pathAnalyticsApi = new PathAnalyticsApi();
