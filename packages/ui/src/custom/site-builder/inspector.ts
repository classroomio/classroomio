import type { TSiteBlockType } from '@cio/utils/validation/site';

export type SiteFieldControl =
  | 'text'
  | 'textarea'
  | 'rich-text'
  | 'image'
  | 'link'
  | 'icon'
  | 'select'
  | 'segmented'
  | 'multi-select'
  | 'toggle'
  | 'number'
  | 'string-list'
  | 'button'
  | 'buttons'
  | 'repeater'
  | 'course'
  | 'course-query'
  | 'post-query';

export type SiteFieldOption = { value: string | number; label: string };

export interface SiteFieldDescriptor {
  /** Path inside the block's props, for example query.source. */
  key: string;
  /** Translation key for the field label. */
  label: string;
  control: SiteFieldControl;
  options?: SiteFieldOption[];
  /** Fields of one item, for a repeater. */
  fields?: SiteFieldDescriptor[];
  /** Key of the item field that names a repeater row in the inspector. */
  itemLabelKey?: string;
  min?: number;
  max?: number;
  maxItems?: number;
  group?: 'content' | 'style' | 'advanced';
  /** Shows the field only while another prop has one of these values. */
  showWhen?: { key: string; equals: string | number | boolean };
}

type Extra = Partial<Omit<SiteFieldDescriptor, 'key' | 'label' | 'control'>>;

interface FieldBuilder {
  text: (key: string, extra?: Extra) => SiteFieldDescriptor;
  textarea: (key: string, extra?: Extra) => SiteFieldDescriptor;
  richText: (key: string, extra?: Extra) => SiteFieldDescriptor;
  image: (key: string, extra?: Extra) => SiteFieldDescriptor;
  link: (key: string, extra?: Extra) => SiteFieldDescriptor;
  icon: (key: string, extra?: Extra) => SiteFieldDescriptor;
  toggle: (key: string, extra?: Extra) => SiteFieldDescriptor;
  number: (key: string, min: number, max: number, extra?: Extra) => SiteFieldDescriptor;
  button: (key: string, extra?: Extra) => SiteFieldDescriptor;
  buttons: (key: string, maxItems: number, extra?: Extra) => SiteFieldDescriptor;
  stringList: (key: string, maxItems: number, extra?: Extra) => SiteFieldDescriptor;
  course: (key: string, extra?: Extra) => SiteFieldDescriptor;
  courseQuery: (key: string, extra?: Extra) => SiteFieldDescriptor;
  postQuery: (key: string, extra?: Extra) => SiteFieldDescriptor;
  select: (key: string, values: readonly (string | number)[], extra?: Extra) => SiteFieldDescriptor;
  segmented: (key: string, values: readonly (string | number)[], extra?: Extra) => SiteFieldDescriptor;
  multiSelect: (key: string, values: readonly (string | number)[], extra?: Extra) => SiteFieldDescriptor;
  repeater: (
    key: string,
    maxItems: number,
    itemLabelKey: string,
    itemFields: (item: FieldBuilder) => SiteFieldDescriptor[],
    extra?: Extra
  ) => SiteFieldDescriptor;
}

function builder(type: string, prefix = ''): FieldBuilder {
  const label = (key: string) => 'site.block.' + type + '.' + prefix + key;
  const field = (control: SiteFieldControl, key: string, extra: Extra = {}): SiteFieldDescriptor => ({
    key,
    label: label(key),
    control,
    ...extra
  });
  const choices = (key: string, values: readonly (string | number)[]): SiteFieldOption[] =>
    values.map((value) => ({ value, label: label(key) + '.option.' + value }));

  return {
    text: (key: string, extra?: Extra) => field('text', key, extra),
    textarea: (key: string, extra?: Extra) => field('textarea', key, extra),
    richText: (key: string, extra?: Extra) => field('rich-text', key, extra),
    image: (key: string, extra?: Extra) => field('image', key, extra),
    link: (key: string, extra?: Extra) => field('link', key, extra),
    icon: (key: string, extra?: Extra) => field('icon', key, extra),
    toggle: (key: string, extra?: Extra) => field('toggle', key, extra),
    number: (key: string, min: number, max: number, extra?: Extra) => field('number', key, { min, max, ...extra }),
    button: (key: string, extra?: Extra) => field('button', key, extra),
    buttons: (key: string, maxItems: number, extra?: Extra) => field('buttons', key, { maxItems, ...extra }),
    stringList: (key: string, maxItems: number, extra?: Extra) => field('string-list', key, { maxItems, ...extra }),
    course: (key: string, extra?: Extra) => field('course', key, extra),
    courseQuery: (key: string, extra?: Extra) => field('course-query', key, extra),
    postQuery: (key: string, extra?: Extra) => field('post-query', key, extra),
    select: (key: string, values: readonly (string | number)[], extra?: Extra) =>
      field('select', key, { options: choices(key, values), ...extra }),
    segmented: (key: string, values: readonly (string | number)[], extra?: Extra) =>
      field('segmented', key, { options: choices(key, values), ...extra }),
    multiSelect: (key: string, values: readonly (string | number)[], extra?: Extra) =>
      field('multi-select', key, { options: choices(key, values), ...extra }),
    repeater: (
      key: string,
      maxItems: number,
      itemLabelKey: string,
      itemFields: (item: FieldBuilder) => SiteFieldDescriptor[],
      extra?: Extra
    ) =>
      field('repeater', key, {
        maxItems,
        itemLabelKey,
        fields: itemFields(builder(type, prefix + key + '.item.')),
        ...extra
      })
  };
}

const ALIGN = ['left', 'center', 'right'] as const;

function heading() {
  const b = builder('heading');

  return [
    b.text('eyebrow'),
    b.textarea('title'),
    b.textarea('subtitle'),
    b.select('level', [1, 2, 3]),
    b.select('size', ['md', 'lg', 'xl', '2xl', '3xl'], { group: 'style' }),
    b.segmented('align', ALIGN, { group: 'style' }),
    b.select('effect', ['none', 'gradient'], { group: 'style' })
  ];
}

function sectionHeader(type: string) {
  const b = builder(type);

  return [b.text('eyebrow'), b.textarea('title'), b.textarea('subtitle')];
}

/**
 * Field descriptors per block type. The editor generates each block's inspector form from these, so adding a block
 * means adding its entry here. Labels are translation keys.
 */
export const SITE_BLOCK_INSPECTORS: Record<TSiteBlockType, SiteFieldDescriptor[]> = {
  heading: heading(),
  'rich-text': (() => {
    const b = builder('rich-text');

    return [b.richText('html'), b.segmented('align', ALIGN, { group: 'style' })];
  })(),
  'button-group': (() => {
    const b = builder('button-group');

    return [b.buttons('items', 6), b.segmented('align', ALIGN, { group: 'style' })];
  })(),
  image: (() => {
    const b = builder('image');

    return [
      b.image('image'),
      b.select('ratio', ['16/9', '4/3', '1/1', '3/2', 'auto'], { group: 'style' }),
      b.text('caption'),
      b.link('link'),
      b.select('frame', ['none', 'window', 'glow', 'tilt'], { group: 'style' })
    ];
  })(),
  video: (() => {
    const b = builder('video');

    return [
      b.text('url'),
      b.image('poster'),
      b.select('ratio', ['16/9', '4/3'], { group: 'style' }),
      b.text('caption')
    ];
  })(),
  'icon-list': (() => {
    const b = builder('icon-list');

    return [
      b.select('columns', [1, 2, 3], { group: 'style' }),
      b.repeater('items', 24, 'title', (item) => [item.icon('icon'), item.text('title'), item.textarea('text')])
    ];
  })(),
  eyebrow: (() => {
    const b = builder('eyebrow');

    return [
      b.text('text'),
      b.select('tone', ['default', 'accent', 'dark'], { group: 'style' }),
      b.segmented('align', ALIGN, { group: 'style' })
    ];
  })(),
  hero: (() => {
    const b = builder('hero');

    return [
      b.text('eyebrow'),
      b.textarea('title'),
      b.textarea('text'),
      b.image('image'),
      b.buttons('buttons', 4),
      b.repeater('stats', 4, 'label', (item) => [item.text('value'), item.text('label')])
    ];
  })(),
  announcement: (() => {
    const b = builder('announcement');

    return [
      b.text('badge'),
      b.text('text'),
      b.text('linkLabel'),
      b.link('link'),
      b.select('tone', ['dark', 'accent', 'light'], { group: 'style' })
    ];
  })(),
  'logo-strip': (() => {
    const b = builder('logo-strip');

    return [
      b.text('title'),
      b.repeater('items', 24, 'name', (item) => [item.text('name'), item.image('image')]),
      b.toggle('marquee', { group: 'style' }),
      b.select('speed', ['slow', 'normal', 'fast'], { group: 'style', showWhen: { key: 'marquee', equals: true } }),
      b.toggle('grayscale', { group: 'style' })
    ];
  })(),
  stats: (() => {
    const b = builder('stats');

    return [b.repeater('items', 8, 'label', (item) => [item.text('value'), item.text('label')])];
  })(),
  'feature-grid': (() => {
    const b = builder('feature-grid');

    return [
      ...sectionHeader('feature-grid'),
      b.select('columns', [2, 3, 4], { group: 'style' }),
      b.repeater('items', 12, 'title', (item) => [
        item.icon('icon'),
        item.text('title'),
        item.textarea('text'),
        item.link('link')
      ])
    ];
  })(),
  bento: (() => {
    const b = builder('bento');

    return [
      ...sectionHeader('bento'),
      b.repeater('items', 12, 'title', (item) => [
        item.text('eyebrow'),
        item.text('title'),
        item.textarea('text'),
        item.icon('icon'),
        item.image('image'),
        item.link('link'),
        item.segmented('span', [1, 2, 3]),
        item.toggle('tall')
      ])
    ];
  })(),
  steps: (() => {
    const b = builder('steps');

    return [
      ...sectionHeader('steps'),
      b.repeater('items', 10, 'title', (item) => [item.text('title'), item.textarea('text')])
    ];
  })(),
  testimonials: (() => {
    const b = builder('testimonials');

    return [
      b.text('eyebrow'),
      b.textarea('title'),
      b.select('source', ['manual', 'reviews']),
      b.number('limit', 1, 12, { showWhen: { key: 'source', equals: 'reviews' } }),
      b.repeater(
        'items',
        24,
        'name',
        (item) => [
          item.text('name'),
          item.text('role'),
          item.textarea('text'),
          item.image('avatar'),
          item.text('postUrl')
        ],
        { showWhen: { key: 'source', equals: 'manual' } }
      )
    ];
  })(),
  faq: (() => {
    const b = builder('faq');

    return [
      ...sectionHeader('faq'),
      b.toggle('allowMultiple', { group: 'style' }),
      b.repeater('items', 50, 'question', (item) => [
        item.text('question'),
        item.textarea('answer'),
        item.text('group')
      ])
    ];
  })(),
  'cta-band': (() => {
    const b = builder('cta-band');

    return [
      b.textarea('title'),
      b.textarea('text'),
      b.buttons('buttons', 4),
      b.segmented('align', ALIGN, { group: 'style' }),
      b.select('tone', ['accent', 'dark', 'surface'], { group: 'style' })
    ];
  })(),
  'pricing-table': (() => {
    const b = builder('pricing-table');

    return [
      ...sectionHeader('pricing-table'),
      b.repeater('plans', 4, 'name', (item) => [
        item.text('name'),
        item.text('price'),
        item.text('period'),
        item.toggle('highlight'),
        item.stringList('features', 16),
        item.button('button')
      ])
    ];
  })(),
  comparison: (() => {
    const b = builder('comparison');

    return [
      b.text('eyebrow'),
      b.textarea('title'),
      b.text('left.heading'),
      b.stringList('left.points', 12),
      b.text('right.heading'),
      b.stringList('right.points', 12)
    ];
  })(),
  team: (() => {
    const b = builder('team');

    return [
      b.text('eyebrow'),
      b.textarea('title'),
      b.repeater('members', 24, 'name', (item) => [
        item.text('name'),
        item.text('role'),
        item.textarea('bio'),
        item.image('avatar')
      ])
    ];
  })(),
  form: (() => {
    const b = builder('form');

    return [
      b.text('title'),
      b.textarea('text'),
      b.repeater('fields', 12, 'label', (item) => [
        item.select('type', ['text', 'email', 'tel', 'textarea', 'select', 'checkbox']),
        item.text('label'),
        item.toggle('required'),
        item.stringList('options', 20, { showWhen: { key: 'type', equals: 'select' } })
      ]),
      b.text('submitLabel'),
      b.textarea('successMessage'),
      b.link('redirect', { group: 'advanced' }),
      b.stringList('notifyEmails', 5, { group: 'advanced' }),
      b.textarea('consentText')
    ];
  })(),
  embed: (() => {
    const b = builder('embed');

    return [b.textarea('code'), b.number('height', 100, 1200, { group: 'style' })];
  })(),
  html: (() => {
    const b = builder('html');

    return [b.textarea('html'), b.number('height', 50, 2000, { group: 'style' })];
  })(),
  'course-grid': (() => {
    const b = builder('course-grid');

    return [...sectionHeader('course-grid'), b.courseQuery('query'), b.text('ctaLabel'), b.text('emptyMessage')];
  })(),
  'course-catalog': (() => {
    const b = builder('course-catalog');

    return [
      b.multiSelect('filters', ['search', 'type', 'pricing', 'tag']),
      b.number('pageSize', 6, 48, { group: 'style' }),
      b.text('ctaLabel'),
      b.text('emptyMessage')
    ];
  })(),
  'featured-course': (() => {
    const b = builder('featured-course');

    return [b.course('courseSlug'), b.text('label'), b.text('ctaLabel')];
  })(),
  'course-reviews': (() => {
    const b = builder('course-reviews');

    return [b.textarea('title'), b.course('courseSlug'), b.number('limit', 1, 12)];
  })(),
  'instructor-cards': (() => {
    const b = builder('instructor-cards');

    return [b.text('eyebrow'), b.textarea('title'), b.select('source', ['all', 'featured']), b.number('limit', 1, 12)];
  })(),
  'live-stats': (() => {
    const b = builder('live-stats');

    return [b.multiSelect('metrics', ['learners', 'courses', 'certificates', 'rating'])];
  })(),
  posts: (() => {
    const b = builder('posts');

    return [b.text('eyebrow'), b.textarea('title'), b.postQuery('query')];
  })(),
  'course-hero': (() => {
    const b = builder('course-hero');

    return [b.toggle('showBreadcrumb'), b.toggle('showFacts'), b.text('ctaLabel')];
  })(),
  'course-curriculum': (() => {
    const b = builder('course-curriculum');

    return [b.text('title'), b.toggle('expandFirst')];
  })(),
  'course-pricing': (() => {
    const b = builder('course-pricing');

    return [b.text('ctaLabel'), b.toggle('showDiscount')];
  })(),
  'course-instructor': [builder('course-instructor').text('title')],
  'course-reviews-section': (() => {
    const b = builder('course-reviews-section');

    return [b.text('title'), b.number('limit', 1, 24)];
  })(),
  'course-chips': (() => {
    const b = builder('course-chips');

    return [b.select('field', ['skills', 'requirements', 'goals']), b.text('title')];
  })(),
  'course-info': (() => {
    const b = builder('course-info');

    return [b.select('section', ['description', 'certificate']), b.text('title')];
  })(),
  'course-glance': (() => {
    const b = builder('course-glance');

    return [
      b.toggle('sticky', { group: 'style' }),
      b.multiSelect('facts', ['type', 'level', 'duration', 'lessons', 'students', 'certificate']),
      b.text('ctaLabel')
    ];
  })()
};
