import { describe, expect, it } from 'vitest';

import { toLessonVideoImage } from './picked-image';

describe('a picture chosen for a lesson video', () => {
  it("is only its address when it is the teacher's own", () => {
    expect(toLessonVideoImage('https://media.example.com/a.jpg')).toEqual({ url: 'https://media.example.com/a.jpg' });
  });

  it('names and links the photographer of an Unsplash photo', () => {
    const url = 'https://images.unsplash.com/photo-1?ixid=abc';
    const photo = {
      id: 'p1',
      user: { name: 'Ada', username: 'ada' },
      urls: { regular: url },
      alt_description: 'A river'
    };

    expect(toLessonVideoImage(url, photo)).toEqual({
      url,
      alt: 'A river',
      credit: {
        author: 'Ada',
        authorUrl: 'https://unsplash.com/@ada?utm_source=classroomio&utm_medium=referral',
        sourceUrl: 'https://unsplash.com/photos/p1?utm_source=classroomio&utm_medium=referral'
      }
    });
  });
});
