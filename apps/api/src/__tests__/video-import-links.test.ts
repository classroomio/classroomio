import { describe, expect, it } from 'vitest';

import {
  buildGoogleDriveDownloadUrl,
  isGoogleDriveHostLink,
  parseGoogleDriveFileLink
} from '@cio/utils/functions/google-drive-link';
import {
  readContentDispositionFileName,
  readUrlFileName,
  resolveVideoFileType
} from '@cio/utils/functions/video-file-type';

const FILE_ID = '1AbCdEfGhIjKlMnOp_-9';

describe('parseGoogleDriveFileLink', () => {
  it.each([
    `https://drive.google.com/uc?id=${FILE_ID}&export=download`,
    `https://drive.google.com/open?id=${FILE_ID}`,
    `https://drive.google.com/file/d/${FILE_ID}/view?usp=sharing`,
    `https://docs.google.com/uc?id=${FILE_ID}`,
    `https://drive.usercontent.google.com/download?id=${FILE_ID}&export=download`
  ])('reads the file id from %s', (link) => {
    expect(parseGoogleDriveFileLink(link)).toEqual({ fileId: FILE_ID, resourceKey: null });
  });

  it('keeps a valid resource key', () => {
    expect(
      parseGoogleDriveFileLink(`https://drive.google.com/file/d/${FILE_ID}/view?resourcekey=0-abcDEF1234`)
    ).toEqual({ fileId: FILE_ID, resourceKey: '0-abcDEF1234' });
  });

  it.each([
    `https://evil.example.com/uc?id=${FILE_ID}`,
    `https://drive.google.com.evil.example/uc?id=${FILE_ID}`,
    `https://user:pass@drive.google.com/uc?id=${FILE_ID}`,
    'https://drive.google.com/uc?id=short',
    'https://drive.google.com/drive/folders/abc',
    `ftp://drive.google.com/uc?id=${FILE_ID}`,
    'not a link'
  ])('ignores %s', (link) => {
    expect(parseGoogleDriveFileLink(link)).toBeNull();
  });
});

describe('isGoogleDriveHostLink', () => {
  it('accepts a Drive host link that names no file', () => {
    expect(isGoogleDriveHostLink('https://drive.google.com/?id/export=download')).toBe(true);
    expect(parseGoogleDriveFileLink('https://drive.google.com/?id/export=download')).toBeNull();
  });

  it('rejects other hosts and non-web links', () => {
    expect(isGoogleDriveHostLink('https://accounts.google.com/signin')).toBe(false);
    expect(isGoogleDriveHostLink('https://zoom.us/rec/download/abc')).toBe(false);
    expect(isGoogleDriveHostLink('ftp://drive.google.com/uc?id=1')).toBe(false);
    expect(isGoogleDriveHostLink('not a link')).toBe(false);
  });
});

describe('buildGoogleDriveDownloadUrl', () => {
  it('builds the direct download link that skips the virus-scan page', () => {
    expect(buildGoogleDriveDownloadUrl({ fileId: FILE_ID, resourceKey: null })).toBe(
      `https://drive.usercontent.google.com/download?id=${FILE_ID}&export=download&confirm=t`
    );
    expect(buildGoogleDriveDownloadUrl({ fileId: FILE_ID, resourceKey: '0-abcDEF1234' })).toBe(
      `https://drive.usercontent.google.com/download?id=${FILE_ID}&export=download&confirm=t&resourcekey=0-abcDEF1234`
    );
  });
});

describe('resolveVideoFileType', () => {
  it('prefers a supported Content-Type and falls back to the first video extension', () => {
    expect(resolveVideoFileType('video/x-matroska; charset=binary', 'clip.mp4')).toBe('video/x-matroska');
    expect(resolveVideoFileType('application/octet-stream', undefined, 'download', 'Class.MOV')).toBe(
      'video/quicktime'
    );
    expect(resolveVideoFileType('text/html', 'page.html')).toBeNull();
    expect(resolveVideoFileType('text/html', 'recording.mp4')).toBeNull();
    expect(resolveVideoFileType('application/json', 'recording.mp4')).toBeNull();
    expect(resolveVideoFileType('audio/mp4', 'recording.mp4')).toBeNull();
    expect(resolveVideoFileType('application/octet-stream', 'clip.constructor')).toBeNull();
    expect(resolveVideoFileType('constructor', 'clip')).toBeNull();
    expect(resolveVideoFileType('application/mp4', 'download')).toBe('video/mp4');
    expect(resolveVideoFileType('video/avi', 'download')).toBe('video/x-msvideo');
    expect(resolveVideoFileType(null, 'archive.zip')).toBeNull();
  });
});

describe('file names from a download', () => {
  it('reads plain and encoded Content-Disposition names', () => {
    expect(readContentDispositionFileName('attachment; filename="Weekly class.mov"')).toBe('Weekly class.mov');
    expect(readContentDispositionFileName("attachment; filename*=UTF-8''Caf%C3%A9.mp4")).toBe('Café.mp4');
    expect(readContentDispositionFileName("attachment; filename*=UTF-8''%E0%A4%A.mp4")).toBe('%E0%A4%A.mp4');
    expect(readContentDispositionFileName("attachment; filename*=UTF-8'en'Caf%C3%A9.mp4")).toBe('Café.mp4');
    expect(readContentDispositionFileName(`attachment; filename="class.mp4"; filename*=UTF-8''%E0%A4%A`)).toBe(
      'class.mp4'
    );
    expect(readContentDispositionFileName('attachment; filename="week 1; intro.mp4"')).toBe('week 1; intro.mp4');
    expect(readContentDispositionFileName('attachment; filename=class.mp4')).toBe('class.mp4');
    expect(readContentDispositionFileName('attachment; filename = "lesson.mp4"')).toBe('lesson.mp4');
    expect(readContentDispositionFileName("attachment; filename* = UTF-8''Caf%C3%A9.mp4")).toBe('Café.mp4');
    expect(readContentDispositionFileName('attachment; filename="class\\"1.mp4"')).toBe('class"1.mp4');
    expect(resolveVideoFileType('application/octet-stream', 'class"1.mp4')).toBe('video/mp4');
    expect(readContentDispositionFileName(undefined)).toBeUndefined();
  });

  it('reads the last path segment of a link', () => {
    expect(readUrlFileName('https://files.example.com/rec/My%20class.mp4?token=x')).toBe('My class.mp4');
    expect(readUrlFileName('https://files.example.com/')).toBeUndefined();
    expect(readUrlFileName('not a link')).toBeUndefined();
  });
});
