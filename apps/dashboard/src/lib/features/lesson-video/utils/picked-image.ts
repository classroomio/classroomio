import type { UnsplashPhoto } from '@cio/ui/custom/editor';

import type { LessonVideoImage } from './types';

const UNSPLASH = 'https://unsplash.com';
const REFERRAL = 'utm_source=classroomio&utm_medium=referral';

/** The picture a teacher chose, as the studio takes it. */
export function toLessonVideoImage(url: string, photo?: UnsplashPhoto): LessonVideoImage {
  if (!photo) return { url };

  const { user, alt_description: description, id } = photo;

  return {
    url,
    ...(description ? { alt: description } : {}),
    credit: {
      author: user.name,
      authorUrl: `${UNSPLASH}/@${user.username}?${REFERRAL}`,
      sourceUrl: `${UNSPLASH}/photos/${id}?${REFERRAL}`
    }
  };
}
