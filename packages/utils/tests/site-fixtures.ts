import type { TSitePageDocument } from '../src/validation/site';

export function buildSiteDocument(): TSitePageDocument {
  return {
    version: 1,
    sections: [
      {
        id: 'sec-hero',
        kind: 'section',
        anchor: 'top',
        style: { background: 'none', paddingY: { desktop: 'lg', mobile: 'md' }, width: 'contained' },
        columns: [
          {
            id: 'col-hero',
            kind: 'column',
            blocks: [
              {
                id: 'blk-hero',
                kind: 'block',
                type: 'hero',
                variant: 'split',
                props: {
                  title: 'Learn <em>faster</em>',
                  buttons: [
                    {
                      id: 'btn-courses',
                      label: 'Browse courses',
                      link: { kind: 'page', value: 'courses' },
                      variant: 'primary'
                    }
                  ],
                  stats: [{ id: 'stat-1', value: '1,500+', label: 'learners' }],
                  image: {
                    url: 'https://cdn.example.com/hero.jpg',
                    assetId: '7b1f7b4a-5a0d-4d6a-9b84-6a8a8a8a8a8a',
                    alt: ''
                  }
                },
                hidden: { mobile: false }
              }
            ]
          }
        ]
      },
      {
        id: 'sec-courses',
        kind: 'section',
        style: { background: 'surface', paddingY: { desktop: 'md' }, width: 'wide' },
        layout: { desktop: '1fr 1fr', mobile: '1fr 1fr' },
        columns: [
          {
            id: 'col-grid',
            kind: 'column',
            blocks: [
              {
                id: 'blk-grid',
                kind: 'block',
                type: 'course-grid',
                props: { query: { source: 'tag', tag: 'data', sort: 'featured', limit: 6, fields: ['image', 'tag'] } }
              }
            ]
          },
          {
            id: 'col-form',
            kind: 'column',
            blocks: [
              {
                id: 'blk-form',
                kind: 'block',
                type: 'form',
                props: {
                  fields: [{ id: 'email', type: 'email', label: 'Email', required: true }],
                  notifyEmails: ['hello@example.com']
                }
              }
            ]
          }
        ]
      }
    ]
  } as TSitePageDocument;
}
