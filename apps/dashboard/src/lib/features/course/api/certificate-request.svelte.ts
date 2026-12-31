import { BaseApiWithErrors, classroomio } from '$lib/utils/services/api';
import { snackbar } from '$features/ui/snackbar/store';

import type {
  CourseCertificateRequest,
  CourseCertificateRequestsPagination,
  CreateCertificateRequestRequest,
  GetCertificateRequestStatusRequest,
  ListCertificateRequestsRequest
} from '../utils/types';

const REQUESTS_PAGE_SIZE = 20;

/**
 * API class for students asking for an unavailable course certificate, and for the course team's list of requests
 */
export class CertificateRequestApi extends BaseApiWithErrors {
  activeCourseId = $state<string | null>(null);
  requestedAt = $state<string | null>(null);
  isStatusLoading = $state(false);
  isRequesting = $state(false);
  requests = $state<CourseCertificateRequest[] | null>(null);
  pagination = $state<CourseCertificateRequestsPagination | null>(null);
  private statusSeq = 0;
  private listSeq = 0;

  async loadStatus(courseId: string) {
    const statusSeq = ++this.statusSeq;
    this.activeCourseId = courseId;
    this.requestedAt = null;
    this.isStatusLoading = true;

    await this.execute<GetCertificateRequestStatusRequest>({
      requestFn: () => classroomio.course[':courseId'].certificate.request.$get({ param: { courseId } }),
      logContext: 'fetching certificate request',
      onSuccess: (response) => {
        if (statusSeq !== this.statusSeq) return;

        this.requestedAt = response.data.requestedAt;
      }
    });

    if (statusSeq === this.statusSeq) {
      this.isStatusLoading = false;
    }
  }

  async request(courseId: string) {
    this.isRequesting = true;

    await this.execute<CreateCertificateRequestRequest>({
      requestFn: () => classroomio.course[':courseId'].certificate.request.$post({ param: { courseId } }),
      logContext: 'requesting certificate',
      onSuccess: (response) => {
        if (courseId !== this.activeCourseId) return;

        this.statusSeq += 1;
        this.isStatusLoading = false;
        this.requestedAt = response.data.requestedAt;
        snackbar.success('course.navItem.certificates.request_success');
      },
      onError: () => {
        snackbar.error('course.navItem.certificates.request_error');
      }
    });

    this.isRequesting = false;
  }

  /** Loads one page of the course's requests. Resolves true when that page replaced the list. */
  async listRequests(courseId: string, page = 1): Promise<boolean> {
    const listSeq = ++this.listSeq;
    let applied = false;

    await this.execute<ListCertificateRequestsRequest>({
      requestFn: () =>
        classroomio.course[':courseId'].certificate.requests.$get({
          param: { courseId },
          query: { page: String(page), limit: String(REQUESTS_PAGE_SIZE) }
        }),
      logContext: 'listing certificate requests',
      onSuccess: (response) => {
        if (listSeq !== this.listSeq) return;

        this.requests = response.data;
        this.pagination = response.pagination;
        applied = true;
      },
      onError: () => {
        if (listSeq !== this.listSeq) return;

        this.requests ??= [];
        snackbar.error('course.navItem.certificates.requests_load_error');
      }
    });

    return applied;
  }

  resetRequests() {
    this.listSeq += 1;
    this.requests = null;
    this.pagination = null;
  }
}

export const certificateRequestApi = /* @__PURE__ */ new CertificateRequestApi();
