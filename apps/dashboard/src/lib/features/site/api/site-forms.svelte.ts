import { BaseApi, classroomio } from '$lib/utils/services/api';
import { snackbar } from '$features/ui/snackbar/store';
import type { ListSiteFormSubmissionsQuery, ListSiteFormSubmissionsRequest, SiteFormSubmission } from '../utils/types';

class SiteFormsApi extends BaseApi {
  submissions = $state<SiteFormSubmission[] | null>(null);
  page = $state(1);
  total = $state(0);
  limit = $state(20);
  hasMore = $state(false);

  async loadSubmissions(query: ListSiteFormSubmissionsQuery) {
    return this.execute<ListSiteFormSubmissionsRequest>({
      requestFn: () => classroomio.site.forms.submissions.$get({ query }),
      logContext: 'loading form submissions',
      onSuccess: (response) => {
        this.submissions = response.data.items;
        this.page = response.data.page;
        this.total = response.data.total;
        this.limit = response.data.limit;
        this.hasMore = response.data.page * response.data.limit < response.data.total;
      },
      onError: (error) => snackbar.error(error.message)
    });
  }

  /**
   * The export route answers with CSV rather than the JSON envelope, so it bypasses `execute` and returns the file.
   */
  async exportCsv(filters: { pageId?: string; blockId?: string }): Promise<Blob | null> {
    const response = await classroomio.site.forms.submissions.export.$get({ query: filters });

    if (!response.ok) {
      snackbar.error('site.forms.export_failed');

      return null;
    }

    return response.blob();
  }
}

export const siteFormsApi = new SiteFormsApi();
