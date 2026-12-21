import { gzipSync } from 'node:zlib';

import nock from 'nock';
import { createAppTester } from 'zapier-platform-core';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

import App from '../src/index';
import { resolveVideoFileType } from '@cio/utils/functions/video-file-type';
import { splitVideoLinks } from '../src/lib/video-import';

const API_ORIGIN = 'https://api.example.test';
const FILE_ORIGIN = 'https://files.example.test';
const STORAGE_ORIGIN = 'https://storage.example.test';
const API = '/public-api/v1';
const VIDEO_BYTES = Buffer.from('fake-mp4-bytes');
const appTester = createAppTester(App);

const createLesson = (App.creates.create_lesson.operation as any).perform;
const uploadVideo = (App.creates.upload_video.operation as any).perform;

function lessonResponse(overrides: Record<string, unknown> = {}) {
  return {
    success: true,
    data: {
      id: 'lesson-9',
      title: 'Week 1',
      slug: 'week-1',
      order: 3,
      sectionId: 'section-2',
      isUnlocked: false,
      public: false,
      videos: [],
      ...overrides
    }
  };
}

const RESERVED_UPLOAD = {
  success: true,
  data: { assetId: 'asset-1', uploadUrl: `${STORAGE_ORIGIN}/upload/asset-1`, expiresAt: '2026-10-01T01:00:00Z' }
};

const COMPLETED_UPLOAD = {
  success: true,
  data: { assetId: 'asset-1', status: 'processing', hlsStatus: 'pending' }
};

function mockVideoUpload(contentType = 'video/mp4', path = '/recording.mp4', sendLength = true) {
  const lengthHeader: Record<string, string> = sendLength ? { 'content-length': String(VIDEO_BYTES.length) } : {};

  nock(FILE_ORIGIN)
    .get(path)
    .reply(200, VIDEO_BYTES, { 'content-type': contentType, ...lengthHeader });

  return nock(STORAGE_ORIGIN)
    .put('/upload/asset-1', (body) => Buffer.from(body, 'hex').equals(VIDEO_BYTES) || body === VIDEO_BYTES.toString())
    .matchHeader('authorization', (value) => value === undefined)
    .reply(200);
}

beforeAll(() => {
  process.env.CIO_API_ORIGIN = API_ORIGIN;
  process.env.CIO_APP_ORIGIN = 'https://app.example.test';
});

afterEach(() => nock.cleanAll());

describe('create_lesson', () => {
  it('adds the lesson to the end of the last section and saves its content', async () => {
    const api = nock(API_ORIGIN)
      .get(`${API}/courses/course-1/sections`)
      .query({ limit: '1' })
      .reply(200, { success: true, data: [{ id: 'section-1' }], pagination: { total: 2 } })
      .get(`${API}/courses/course-1/sections`)
      .query({ limit: '1', page: '2' })
      .reply(200, { success: true, data: [{ id: 'section-2' }], pagination: { total: 2 } })
      .post(`${API}/courses/course-1/lessons`, {
        title: 'Week 1',
        sectionId: 'section-2',
        isUnlocked: false
      })
      .reply(201, lessonResponse())
      .post(`${API}/courses/course-1/lessons/lesson-9/blocks`, { type: 'note', content: '<p>Read this first</p>' })
      .reply(201, { success: true, data: { id: 'block-1' } })
      .put(`${API}/courses/course-1/lessons/lesson-9`, { isUnlocked: true })
      .reply(200, lessonResponse({ isUnlocked: true }));

    const result = await appTester(createLesson, {
      inputData: { courseId: 'course-1', title: ' Week 1 ', content: '<p>Read this first</p>' }
    });

    expect(result).toMatchObject({ id: 'lesson-9', order: 3, sectionId: 'section-2' });
    expect(api.isDone()).toBe(true);
  });

  it('uses the chosen section, releases the lesson and skips the note when there is no content', async () => {
    const api = nock(API_ORIGIN)
      .post(`${API}/courses/course-1/lessons`, {
        title: 'Intro',
        sectionId: 'section-1',
        isUnlocked: true
      })
      .reply(201, lessonResponse({ title: 'Intro', order: 1, sectionId: 'section-1', isUnlocked: true }));

    const result = await appTester(createLesson, {
      inputData: { courseId: 'course-1', sectionId: 'section-1', title: 'Intro', isUnlocked: true }
    });

    expect(result).toMatchObject({ order: 1, isUnlocked: true });
    expect(api.isDone()).toBe(true);
  });

  it.each([false, 'false'])('holds the lesson back when Release to Students is %j', async (isUnlocked) => {
    const api = nock(API_ORIGIN)
      .post(`${API}/courses/course-1/lessons`, { title: 'Intro', sectionId: 'section-1', isUnlocked: false })
      .reply(201, lessonResponse({ title: 'Intro', order: 1, sectionId: 'section-1', isUnlocked: false }));

    await appTester(createLesson, {
      inputData: { courseId: 'course-1', sectionId: 'section-1', title: 'Intro', isUnlocked }
    });

    expect(api.isDone()).toBe(true);
  });

  it('releases the lesson when Release to Students is empty', async () => {
    const api = nock(API_ORIGIN)
      .post(`${API}/courses/course-1/lessons`, { title: 'Intro', sectionId: 'section-1', isUnlocked: true })
      .reply(201, lessonResponse({ title: 'Intro', order: 1, sectionId: 'section-1', isUnlocked: true }));

    await appTester(createLesson, {
      inputData: { courseId: 'course-1', sectionId: 'section-1', title: 'Intro', isUnlocked: '' }
    });

    expect(api.isDone()).toBe(true);
  });

  it.each(['maybe', 1])(
    'refuses an unrecognised Release to Students value %j before creating anything',
    async (isUnlocked) => {
      const api = nock(API_ORIGIN).post(`${API}/courses/course-1/lessons`).reply(201, lessonResponse());

      await expect(
        appTester(createLesson, {
          inputData: {
            courseId: 'course-1',
            sectionId: 'section-1',
            title: 'Intro',
            videoFile: `${FILE_ORIGIN}/recording.mp4`,
            isUnlocked
          }
        })
      ).rejects.toThrow('Release to Students must be true or false');
      expect(api.isDone()).toBe(false);
    }
  );

  it('keeps the line breaks of plain-text content', async () => {
    const api = nock(API_ORIGIN)
      .post(`${API}/courses/course-1/lessons`)
      .reply(201, lessonResponse())
      .post(`${API}/courses/course-1/lessons/lesson-9/blocks`, {
        type: 'note',
        content: '<p>Welcome &amp; hello<br>Read &lt;this&gt; first</p><p>Then watch the video</p>'
      })
      .reply(201, { success: true, data: { id: 'block-1' } })
      .put(`${API}/courses/course-1/lessons/lesson-9`, { isUnlocked: true })
      .reply(200, lessonResponse({ isUnlocked: true }));

    await appTester(createLesson, {
      inputData: {
        courseId: 'course-1',
        sectionId: 'section-1',
        title: 'Week 1',
        content: 'Welcome & hello\r\nRead <this> first\n\n\nThen watch the video\n'
      }
    });

    expect(api.isDone()).toBe(true);
  });

  it('adds a top-level lesson when the course has no sections', async () => {
    const api = nock(API_ORIGIN)
      .get(`${API}/courses/course-1/sections`)
      .query({ limit: '1' })
      .reply(200, { success: true, data: [], pagination: { total: 0 } })
      .post(`${API}/courses/course-1/lessons`, { title: 'Recap', isUnlocked: true })
      .reply(201, lessonResponse({ title: 'Recap', order: 5, sectionId: null }));

    const result = await appTester(createLesson, { inputData: { courseId: 'course-1', title: 'Recap' } });

    expect(result).toMatchObject({ order: 5, sectionId: null });
    expect(api.isDone()).toBe(true);
  });

  it('creates the lesson locked and names it when its content cannot be saved', async () => {
    const api = nock(API_ORIGIN)
      .post(`${API}/courses/course-1/lessons`, {
        title: 'Week 1',
        sectionId: 'section-1',
        isUnlocked: false
      })
      .reply(201, lessonResponse())
      .post(`${API}/courses/course-1/lessons/lesson-9/blocks`)
      .reply(400, { success: false, error: 'Invalid note', code: 'VALIDATION_ERROR' });

    const run = appTester(createLesson, {
      inputData: { courseId: 'course-1', sectionId: 'section-1', title: 'Week 1', content: 'Hello' }
    });

    await expect(run).rejects.toMatchObject({ name: 'HaltedError' });
    await expect(run).rejects.toThrow(/Week 1\\?" was created, but its content could not be saved: Invalid note\./);
    await expect(run).rejects.toThrow('release the lesson there');
    expect(api.isDone()).toBe(true);
  });

  it('does not release a lesson whose content was saved while the release was turned off', async () => {
    const api = nock(API_ORIGIN)
      .post(`${API}/courses/course-1/lessons`, {
        title: 'Week 1',
        sectionId: 'section-1',
        isUnlocked: false
      })
      .reply(201, lessonResponse())
      .post(`${API}/courses/course-1/lessons/lesson-9/blocks`, { type: 'note', content: '<p>Hello</p>' })
      .reply(201, { success: true, data: { id: 'block-1' } });

    const result = await appTester(createLesson, {
      inputData: { courseId: 'course-1', sectionId: 'section-1', title: 'Week 1', content: 'Hello', isUnlocked: false }
    });

    expect(result).toMatchObject({ id: 'lesson-9', isUnlocked: false });
    expect(api.isDone()).toBe(true);
  });

  it('names the lesson when it cannot be released after its content was saved', async () => {
    const api = nock(API_ORIGIN)
      .post(`${API}/courses/course-1/lessons`, {
        title: 'Week 1',
        sectionId: 'section-1',
        isUnlocked: false
      })
      .reply(201, lessonResponse())
      .post(`${API}/courses/course-1/lessons/lesson-9/blocks`, { type: 'note', content: '<p>Hello</p>' })
      .reply(201, { success: true, data: { id: 'block-1' } })
      .put(`${API}/courses/course-1/lessons/lesson-9`, { isUnlocked: true })
      .reply(400, { success: false, error: 'Lesson could not be released', code: 'VALIDATION_ERROR' });

    const run = appTester(createLesson, {
      inputData: { courseId: 'course-1', sectionId: 'section-1', title: 'Week 1', content: 'Hello' }
    });

    await expect(run).rejects.toMatchObject({ name: 'HaltedError' });
    await expect(run).rejects.toThrow(
      /content saved, but it could not be released to students: Lesson could not be released\./
    );
    expect(api.isDone()).toBe(true);
  });

  it('uploads the video and attaches it to the new lesson', async () => {
    const storage = mockVideoUpload();
    const api = nock(API_ORIGIN)
      .post(`${API}/assets`, {
        kind: 'video',
        fileName: 'recording.mp4',
        mimeType: 'video/mp4',
        byteSize: VIDEO_BYTES.length
      })
      .reply(201, RESERVED_UPLOAD)
      .post(`${API}/assets/asset-1/complete`)
      .reply(200, COMPLETED_UPLOAD)
      .post(`${API}/courses/course-1/lessons`, {
        title: 'Week 1',
        sectionId: 'section-1',
        isUnlocked: true,
        videos: [{ type: 'upload', assetId: 'asset-1' }]
      })
      .reply(201, lessonResponse({ videos: [{ type: 'upload', assetId: 'asset-1' }] }));

    const result = await appTester(createLesson, {
      inputData: {
        courseId: 'course-1',
        sectionId: 'section-1',
        title: 'Week 1',
        videoFile: `${FILE_ORIGIN}/recording.mp4`
      }
    });

    expect(result).toMatchObject({ videos: [{ type: 'upload', assetId: 'asset-1' }] });
    expect(api.isDone()).toBe(true);
    expect(storage.isDone()).toBe(true);
  });

  it('halts with the uploaded asset id when creating the lesson fails', async () => {
    const storage = mockVideoUpload();
    const api = nock(API_ORIGIN)
      .post(`${API}/assets`, {
        kind: 'video',
        fileName: 'recording.mp4',
        mimeType: 'video/mp4',
        byteSize: VIDEO_BYTES.length
      })
      .reply(201, RESERVED_UPLOAD)
      .post(`${API}/assets/asset-1/complete`)
      .reply(200, COMPLETED_UPLOAD)
      .post(`${API}/courses/course-1/lessons`, {
        title: 'Week 1',
        sectionId: 'section-1',
        isUnlocked: true,
        videos: [{ type: 'upload', assetId: 'asset-1' }]
      })
      .reply(400, { success: false, error: 'Lesson could not be created', code: 'VALIDATION_ERROR' });

    const run = appTester(createLesson, {
      inputData: {
        courseId: 'course-1',
        sectionId: 'section-1',
        title: 'Week 1',
        videoFile: `${FILE_ORIGIN}/recording.mp4`
      }
    });
    const error = await run.catch((caught: unknown) => caught);

    expect(error).toMatchObject({ name: 'HaltedError' });
    expect((error as Error).message).toContain('assetId asset-1');
    expect((error as Error).message).toContain('Lesson could not be created');
    expect(api.isDone()).toBe(true);
    expect(storage.isDone()).toBe(true);
  });
});

describe('upload_video', () => {
  it('uploads a file with no declared length to the media library and starts processing', async () => {
    const storage = mockVideoUpload('application/octet-stream', '/zoom/recording.mov', false);
    const api = nock(API_ORIGIN)
      .post(`${API}/assets`, {
        kind: 'video',
        fileName: 'Kickoff call.mov',
        mimeType: 'video/quicktime',
        byteSize: VIDEO_BYTES.length
      })
      .reply(201, RESERVED_UPLOAD)
      .post(`${API}/assets/asset-1/complete`)
      .reply(200, COMPLETED_UPLOAD);

    const result = await appTester(uploadVideo, {
      inputData: { videoFile: `${FILE_ORIGIN}/zoom/recording.mov`, fileName: 'Kickoff call.mov' }
    });

    expect(result).toEqual({
      assetId: 'asset-1',
      assetIds: ['asset-1'],
      status: 'processing',
      hlsStatus: 'pending',
      fileName: 'Kickoff call.mov',
      mimeType: 'video/quicktime',
      byteSize: VIDEO_BYTES.length
    });
    expect(api.isDone()).toBe(true);
    expect(storage.isDone()).toBe(true);
  });

  it("reads the type from the downloaded file's name when the title has no extension", async () => {
    mockVideoUpload('application/octet-stream', '/zoom/recording.mov');
    const api = nock(API_ORIGIN)
      .post(`${API}/assets`, {
        kind: 'video',
        fileName: 'Weekly class',
        mimeType: 'video/quicktime',
        byteSize: VIDEO_BYTES.length
      })
      .reply(201, RESERVED_UPLOAD)
      .post(`${API}/assets/asset-1/complete`)
      .reply(200, COMPLETED_UPLOAD);

    const result = await appTester(uploadVideo, {
      inputData: { videoFile: `${FILE_ORIGIN}/zoom/recording.mov`, fileName: 'Weekly class' }
    });

    expect(result).toMatchObject({ fileName: 'Weekly class', mimeType: 'video/quicktime' });
    expect(api.isDone()).toBe(true);
  });

  it('keeps the downloaded file name when no title is given', async () => {
    mockVideoUpload();
    nock(API_ORIGIN)
      .post(`${API}/assets`, (body) => body.fileName === 'recording.mp4')
      .reply(201, RESERVED_UPLOAD)
      .post(`${API}/assets/asset-1/complete`)
      .reply(200, COMPLETED_UPLOAD);

    const result = await appTester(uploadVideo, { inputData: { videoFile: `${FILE_ORIGIN}/recording.mp4` } });

    expect(result).toMatchObject({ assetId: 'asset-1', fileName: 'recording.mp4' });
  });

  it('measures a compressed download by the bytes it uploads, not its Content-Length', async () => {
    const compressed = gzipSync(Buffer.alloc(5_000, 'v'));
    nock(FILE_ORIGIN)
      .get('/gzip.mp4')
      .reply(200, compressed, {
        'content-type': 'video/mp4',
        'content-encoding': 'gzip',
        'content-length': String(compressed.length)
      });
    const reservation = nock(API_ORIGIN)
      .post(`${API}/assets`, (body) => body.byteSize === 5_000)
      .reply(500, { success: false, error: 'stop here' });

    await expect(appTester(uploadVideo, { inputData: { videoFile: `${FILE_ORIGIN}/gzip.mp4` } })).rejects.toThrow(
      'stop here'
    );
    expect(reservation.isDone()).toBe(true);
  });

  it('waits and retries when the file host is throttling', async () => {
    nock(FILE_ORIGIN).get('/busy.mp4').reply(429, 'slow down', { 'retry-after': '60' });

    await expect(appTester(uploadVideo, { inputData: { videoFile: `${FILE_ORIGIN}/busy.mp4` } })).rejects.toMatchObject(
      { name: 'ThrottledError', message: expect.stringContaining('60') }
    );
  });

  it('refuses a file that is not a supported video before reserving anything', async () => {
    nock(FILE_ORIGIN).get('/notes.pdf').reply(200, 'pdf', { 'content-type': 'application/pdf' });

    await expect(appTester(uploadVideo, { inputData: { videoFile: `${FILE_ORIGIN}/notes.pdf` } })).rejects.toThrow(
      'notes.pdf is not a supported video'
    );
  });

  it('reports a file that cannot be downloaded', async () => {
    nock(FILE_ORIGIN).get('/gone.mp4').reply(404, 'Not found');

    await expect(appTester(uploadVideo, { inputData: { videoFile: `${FILE_ORIGIN}/gone.mp4` } })).rejects.toThrow(
      'The video file could not be downloaded (HTTP 404)'
    );
  });

  it('reports a storage rejection without completing a missing upload', async () => {
    nock(FILE_ORIGIN)
      .get('/recording.mp4')
      .reply(200, VIDEO_BYTES, { 'content-type': 'video/mp4', 'content-length': String(VIDEO_BYTES.length) });
    nock(STORAGE_ORIGIN).put('/upload/asset-1').reply(403, '<Error>SignatureDoesNotMatch</Error>');
    const api = nock(API_ORIGIN).post(`${API}/assets`).reply(201, RESERVED_UPLOAD);
    const complete = nock(API_ORIGIN).post(`${API}/assets/asset-1/complete`).reply(200, COMPLETED_UPLOAD);

    await expect(appTester(uploadVideo, { inputData: { videoFile: `${FILE_ORIGIN}/recording.mp4` } })).rejects.toThrow(
      'ClassroomIO storage rejected the video upload (HTTP 403)'
    );
    expect(api.isDone()).toBe(true);
    expect(complete.isDone()).toBe(false);
  });
});

describe('upload_video from a link', () => {
  const ZOOM_LINK = 'https://zoom.example.test/rec/download/abc?access_token=x,y';
  const DRIVE_LINK = 'https://drive.google.com/uc?id=1AbCdEfGhIjKlMnOp&export=download';

  function importResponse(assetId: string, title: string) {
    return { success: true, data: { assetId, title, status: 'processing', hlsStatus: 'none' } };
  }

  it('asks ClassroomIO to download the link without fetching it in Zapier', async () => {
    const api = nock(API_ORIGIN)
      .post(`${API}/assets/import`, { url: ZOOM_LINK, title: 'Weekly class' })
      .reply(202, importResponse('asset-7', 'Weekly class'));

    const result = await appTester(uploadVideo, { inputData: { videoUrl: ZOOM_LINK, fileName: 'Weekly class' } });

    expect(result).toEqual({
      assetId: 'asset-7',
      assetIds: ['asset-7'],
      status: 'processing',
      hlsStatus: 'none',
      fileName: 'Weekly class',
      mimeType: null,
      byteSize: null
    });
    expect(api.isDone()).toBe(true);
  });

  it('imports each comma-separated link as its own numbered video', async () => {
    const api = nock(API_ORIGIN)
      .post(`${API}/assets/import`, { url: ZOOM_LINK, title: 'Standup (1)' })
      .reply(202, importResponse('asset-1', 'Standup (1)'))
      .post(`${API}/assets/import`, { url: DRIVE_LINK, title: 'Standup (2)' })
      .reply(202, importResponse('asset-2', 'Standup (2)'));

    const result = await appTester(uploadVideo, {
      inputData: { videoUrl: `${ZOOM_LINK},${DRIVE_LINK}`, fileName: 'Standup' }
    });

    expect(result).toMatchObject({ assetId: 'asset-1', assetIds: ['asset-1', 'asset-2'], fileName: 'Standup (1)' });
    expect(api.isDone()).toBe(true);
  });

  it('leaves the title to ClassroomIO when none is given', async () => {
    const api = nock(API_ORIGIN)
      .post(`${API}/assets/import`, (body) => body.url === DRIVE_LINK && !('title' in body))
      .reply(202, importResponse('asset-3', 'Final.mp4'));

    const result = await appTester(uploadVideo, { inputData: { videoUrl: DRIVE_LINK } });

    expect(result).toMatchObject({ fileName: 'Final.mp4' });
    expect(api.isDone()).toBe(true);
  });

  it("reports ClassroomIO's reason when a link cannot be imported", async () => {
    nock(API_ORIGIN).post(`${API}/assets/import`).reply(422, {
      success: false,
      error: 'The link returned a web page instead of a video. Share the file with Anyone with the link.',
      code: 'IMPORT_SOURCE_NOT_VIDEO'
    });

    await expect(appTester(uploadVideo, { inputData: { videoUrl: DRIVE_LINK } })).rejects.toThrow(
      'Share the file with Anyone with the link'
    );
  });

  it("waits and shows ClassroomIO's reason when the first link is over the import limit", async () => {
    nock(API_ORIGIN).post(`${API}/assets/import`).reply(429, {
      success: false,
      error: 'The organization already has 5 video imports running.',
      code: 'IMPORT_LIMIT_REACHED'
    });

    const run = appTester(uploadVideo, { inputData: { videoUrl: DRIVE_LINK } });

    await expect(run).rejects.toMatchObject({ name: 'ThrottledError' });
    await expect(run).rejects.toThrow('already has 5 video imports running');
  });

  it.each([
    [422, { error: 'The link returned a web page instead of the video.', code: 'IMPORT_SOURCE_NOT_VIDEO' }],
    [429, { error: 'The organization already has 5 video imports running.', code: 'IMPORT_LIMIT_REACHED' }]
  ])(
    'halts instead of failing on a %i after a link was imported, so a replay cannot import it twice',
    async (status, body) => {
      nock(API_ORIGIN)
        .post(`${API}/assets/import`)
        .reply(202, importResponse('asset-1', 'Standup (1)'))
        .post(`${API}/assets/import`)
        .reply(status, { success: false, ...body });

      const run = appTester(uploadVideo, {
        inputData: { videoUrl: `${ZOOM_LINK},${DRIVE_LINK}`, fileName: 'Standup' }
      });

      await expect(run).rejects.toMatchObject({ name: 'HaltedError' });
      await expect(run).rejects.toThrow(`Link 2 of 2 could not be imported: ${body.error}`);
    }
  );

  it('refuses more than four links before importing any', async () => {
    const api = nock(API_ORIGIN).post(`${API}/assets/import`).reply(202, importResponse('asset-1', 'x'));
    const links = Array.from({ length: 5 }, (_, index) => `https://files.example.test/${index}.mp4`).join(',');

    await expect(appTester(uploadVideo, { inputData: { videoUrl: links } })).rejects.toThrow(
      'Import at most 4 videos per step'
    );
    expect(api.isDone()).toBe(false);
  });

  it('needs exactly one of Video URL and Video', async () => {
    await expect(appTester(uploadVideo, { inputData: {} })).rejects.toThrow('Fill in Video URL or Video.');
    await expect(
      appTester(uploadVideo, { inputData: { videoUrl: DRIVE_LINK, videoFile: `${FILE_ORIGIN}/recording.mp4` } })
    ).rejects.toThrow('Fill in Video URL or Video, not both.');
  });
});

describe('splitVideoLinks', () => {
  it('splits on commas that start a new link and keeps commas inside a link', () => {
    expect(splitVideoLinks('https://a.test/1?x=1,2, https://b.test/2')).toEqual([
      'https://a.test/1?x=1,2',
      'https://b.test/2'
    ]);
    expect(splitVideoLinks('  ')).toEqual([]);
  });
});

describe('resolveVideoFileType', () => {
  it('prefers a supported Content-Type and falls back to the extension', () => {
    expect(resolveVideoFileType('video/x-matroska; charset=binary', 'clip.mp4')).toBe('video/x-matroska');
    expect(resolveVideoFileType('application/octet-stream', 'clip.M4V')).toBe('video/mp4');
    expect(resolveVideoFileType(null, 'clip.avi')).toBe('video/x-msvideo');
    expect(resolveVideoFileType('video/webm', 'clip.webm')).toBeNull();
  });

  it('does not take a web page for a video because its link ends in .mp4', () => {
    expect(resolveVideoFileType('text/html; charset=utf-8', 'recording.mp4')).toBeNull();
  });

  it('uses the first file name with a video extension', () => {
    expect(resolveVideoFileType('application/octet-stream', 'download', 'Weekly class.mov')).toBe('video/quicktime');
    expect(resolveVideoFileType('application/octet-stream', 'recording.mp4', 'Weekly class.mov')).toBe('video/mp4');
    expect(resolveVideoFileType('application/octet-stream', undefined, 'Weekly class')).toBeNull();
  });
});

describe('section_list', () => {
  it('lists the sections of the selected course with a label for untitled ones', async () => {
    const api = nock(API_ORIGIN)
      .get(`${API}/courses/course-1/sections`)
      .query({ page: '1', limit: '100' })
      .reply(200, {
        success: true,
        data: [
          { id: 'section-1', title: 'Basics' },
          { id: 'section-2', title: null }
        ]
      });

    const perform = (App.triggers.section_list.operation as any).perform;
    const result = await appTester(perform, { inputData: { courseId: 'course-1' }, meta: { page: 0 } } as any);

    expect(result).toEqual([
      { id: 'section-1', title: 'Basics' },
      { id: 'section-2', title: 'Untitled section' }
    ]);
    expect(api.isDone()).toBe(true);
  });
});
