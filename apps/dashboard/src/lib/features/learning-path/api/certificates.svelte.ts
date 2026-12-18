import { BaseApiWithErrors, classroomio } from '$lib/utils/services/api';
import { snackbar } from '$features/ui/snackbar/store';
import type {
  GetPathCertificateRequest,
  PathCertificateDetails,
  ReinstatePathCertificateRequest,
  RevokePathCertificateRequest
} from '../utils/types';

class PathCertificateApi extends BaseApiWithErrors {
  details = $state<PathCertificateDetails | null>(null);
  isLoadingDetails = $state(false);
  isMutating = $state(false);
  private detailsRequestSeq = 0;

  async loadDetails(pathId: string, personId: string) {
    const seq = ++this.detailsRequestSeq;
    this.details = null;
    this.isLoadingDetails = true;

    await this.execute<GetPathCertificateRequest>({
      requestFn: () =>
        classroomio['learning-path'][':pathId']['certificates'][':personId'].$get({
          param: { pathId, personId }
        }),
      logContext: 'loading path certificate',
      onSuccess: (result) => {
        if (seq !== this.detailsRequestSeq) return;
        this.details = result.data;
      },
      onError: () => {
        if (seq !== this.detailsRequestSeq) return;
        snackbar.error('course.navItem.people.snackbar.failed_load_certificate');
      }
    });

    if (seq === this.detailsRequestSeq) {
      this.isLoadingDetails = false;
    }
  }

  /** Returns the revoked certificate, or null when the request failed. */
  async revoke(pathId: string, certificateId: string, reason: string) {
    this.isMutating = true;

    const result = await this.execute<RevokePathCertificateRequest>({
      requestFn: () =>
        classroomio['learning-path'][':pathId']['certificates'][':certificateId']['revoke'].$post({
          param: { pathId, certificateId },
          json: { reason }
        }),
      logContext: 'revoking path certificate',
      onSuccess: () => {
        snackbar.success('course.navItem.people.snackbar.certificate_revoked');
      },
      onError: () => {
        snackbar.error('course.navItem.people.snackbar.failed_revoke');
      }
    });

    this.isMutating = false;

    return result?.data ?? null;
  }

  /** Returns the reinstated certificate, or null when the request failed. */
  async reinstate(pathId: string, certificateId: string) {
    this.isMutating = true;

    const result = await this.execute<ReinstatePathCertificateRequest>({
      requestFn: () =>
        classroomio['learning-path'][':pathId']['certificates'][':certificateId']['reinstate'].$post({
          param: { pathId, certificateId }
        }),
      logContext: 'reinstating path certificate',
      onSuccess: () => {
        snackbar.success('course.navItem.people.snackbar.certificate_reinstated');
      },
      onError: () => {
        snackbar.error('course.navItem.people.snackbar.failed_reinstate');
      }
    });

    this.isMutating = false;

    return result?.data ?? null;
  }
}

export const pathCertificateApi = new PathCertificateApi();
