import type { THtmlPageCreate, THtmlPageGenerate, THtmlPageRename } from '@cio/utils/validation/block';
import { BaseApiWithErrors, classroomio } from '$lib/utils/services/api';
import type { RequestConfig } from '$lib/utils/services/api/types';
import { snackbar } from '$features/ui/snackbar/store';
import { showLimitReachedPromptForError } from '$features/ui/utils/limit-reached-utils';
import type {
  BlockEditHost,
  CreateHtmlPageRequest,
  CreateKbPageHtmlPageRequest,
  GenerateHtmlPageRequest,
  GetHtmlPageRequest,
  HtmlPage,
  RenameHtmlPageRequest
} from '../utils/types';

const GENERATE_REQUEST: RequestConfig = { timeout: 240_000, retries: 0 };

export class HtmlPageApi extends BaseApiWithErrors {
  /**
   * Stores an uploaded or pasted page on the lesson or kb page the editor writes to.
   * @returns the stored page, or null after showing an error or the limit prompt.
   */
  async create(host: BlockEditHost, input: THtmlPageCreate): Promise<HtmlPage | null> {
    let page: HtmlPage | null = null;
    const onSuccess = (response: { data: HtmlPage }) => {
      page = response.data;
    };
    const onError = (error: Parameters<typeof showLimitReachedPromptForError>[0]) => {
      if (showLimitReachedPromptForError(error)) return;

      snackbar.error('course.navItem.lessons.materials.blocks.html.save_error');
    };

    if ('kbPageId' in host) {
      await this.execute<CreateKbPageHtmlPageRequest>({
        requestFn: () =>
          classroomio.kb[':kbPageId'].blocks['html-pages'].$post({ param: { kbPageId: host.kbPageId }, json: input }),
        logContext: 'storing kb page html page',
        onSuccess,
        onError
      });

      return page;
    }

    await this.execute<CreateHtmlPageRequest>({
      requestFn: () =>
        classroomio.course[':courseId'].lesson[':lessonId'].blocks['html-pages'].$post({
          param: { courseId: host.courseId, lessonId: host.lessonId },
          json: input
        }),
      logContext: 'storing html page',
      onSuccess,
      onError
    });

    return page;
  }

  /**
   * Generates a page with AI, or rewrites the page `input.assetId` points at. Lessons only: AI use is charged to a course.
   * @returns the new page, or null after showing an error or the limit prompt.
   */
  async generate(host: { courseId: string; lessonId: string }, input: THtmlPageGenerate): Promise<HtmlPage | null> {
    let page: HtmlPage | null = null;

    await this.execute<GenerateHtmlPageRequest>({
      requestFn: () =>
        classroomio.course[':courseId'].lesson[':lessonId'].blocks['html-pages'].generate.$post(
          {
            param: { courseId: host.courseId, lessonId: host.lessonId },
            json: input
          },
          { init: GENERATE_REQUEST }
        ),
      logContext: 'generating html page',
      onSuccess: (response) => {
        page = response.data;
      },
      onError: (error) => {
        if (showLimitReachedPromptForError(error)) return;

        snackbar.error('course.navItem.lessons.materials.blocks.html.generate_error');
      }
    });

    return page;
  }

  /**
   * Reads a library page with a signed URL to show it.
   * @returns the page, or null after showing an error.
   */
  async get(host: BlockEditHost, assetId: string): Promise<HtmlPage | null> {
    let page: HtmlPage | null = null;

    await this.execute<GetHtmlPageRequest>({
      requestFn: () =>
        classroomio.course[':courseId'].lesson[':lessonId'].blocks['html-pages'][':assetId'].$get({
          param: { courseId: host.courseId, lessonId: host.lessonId, assetId }
        }),
      logContext: 'reading html page',
      onSuccess: (response) => {
        page = response.data;
      },
      onError: () => {
        snackbar.error('course.navItem.lessons.materials.blocks.html.save_error');
      }
    });

    return page;
  }

  /**
   * Renames a page in the library, which renames it in every block that shows it.
   * @returns the renamed page, or null after showing an error.
   */
  async rename(host: BlockEditHost, assetId: string, input: THtmlPageRename): Promise<HtmlPage | null> {
    let page: HtmlPage | null = null;

    await this.execute<RenameHtmlPageRequest>({
      requestFn: () =>
        classroomio.course[':courseId'].lesson[':lessonId'].blocks['html-pages'][':assetId'].$put({
          param: { courseId: host.courseId, lessonId: host.lessonId, assetId },
          json: input
        }),
      logContext: 'renaming html page',
      onSuccess: (response) => {
        page = response.data;
      },
      onError: () => {
        snackbar.error('course.navItem.lessons.materials.blocks.html.rename_error');
      }
    });

    return page;
  }
}
