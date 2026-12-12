<script module>
  import { defineMeta } from '@storybook/addon-svelte-csf';
  import {
    BLOCK_SAMPLES,
    SitePage,
    SitePostArticle,
    singleBlockDocument,
    uptrailChrome,
    uptrailCourseTemplate,
    uptrailPosts,
    uptrailTheme
  } from '@cio/ui/custom/site-builder';

  const { Story } = defineMeta({
    title: 'Templates/Site Builder/Blocks',
    parameters: {
      layout: 'fullscreen'
    },
    tags: ['autodocs']
  });

  const BLOCK_ID = 'story-block';

  const bareChrome = {
    ...uptrailChrome,
    header: { ...uptrailChrome.header, items: [] },
    announcement: undefined,
    cookieBanner: undefined,
    floatingContact: undefined
  };

  const shared = {
    chrome: bareChrome,
    theme: uptrailTheme,
    course: uptrailCourseTemplate,
    disableLinks: true
  };

  const articleBody =
    '<p>Learning on a schedule is hard. These are the habits that kept our cohorts moving.</p><h2>Start small</h2><p>Pick one lesson a day and protect the time for it.</p><ul><li>Same time each day</li><li>One clear goal</li></ul><blockquote>Consistency beats intensity.</blockquote><h3>Keep a log</h3><p>Write down what you finished and what you will do next.</p>';

  const articleTags = [
    { name: 'Study tips', slug: 'study-tips' },
    { name: 'Community', slug: 'community' }
  ];

  const articleRelated = uptrailPosts.slice(0, 3);

  function view(type, variant, empty = false, overrides = {}, sectionStyle = undefined) {
    const sample = BLOCK_SAMPLES[type];
    const props = { ...sample.props, ...overrides };

    return {
      document: singleBlockDocument(type, props, { id: BLOCK_ID, variant, sectionStyle }),
      data: sample.data && !empty ? { [BLOCK_ID]: sample.data } : {}
    };
  }
</script>

<Story name="Heading">
  <SitePage {...view('heading')} {...shared} />
</Story>

<Story name="Heading / Gradient Display">
  <SitePage
    {...view(
      'heading',
      undefined,
      false,
      { size: '3xl', effect: 'gradient', align: 'center' },
      { decoration: 'glow', paddingY: 'xl' }
    )}
    {...shared}
  />
</Story>

<Story name="Section Decoration / Grid">
  <SitePage
    {...view('heading', undefined, false, { align: 'center' }, { decoration: 'grid', paddingY: 'xl' })}
    {...shared}
  />
</Story>

<Story name="Section Decoration / Dots">
  <SitePage
    {...view('heading', undefined, false, { align: 'center' }, { decoration: 'dots', paddingY: 'xl' })}
    {...shared}
  />
</Story>

<Story name="Section Decoration / Aurora">
  <SitePage
    {...view(
      'heading',
      undefined,
      false,
      { align: 'center' },
      { decoration: 'aurora', background: 'dark', paddingY: 'xl' }
    )}
    {...shared}
  />
</Story>

<Story name="Rich Text">
  <SitePage {...view('rich-text')} {...shared} />
</Story>

<Story name="Button Group">
  <SitePage {...view('button-group')} {...shared} />
</Story>

<Story name="Image">
  <SitePage {...view('image')} {...shared} />
</Story>

<Story name="Image / Window Frame">
  <SitePage {...view('image', undefined, false, { frame: 'window' })} {...shared} />
</Story>

<Story name="Image / Glow Frame">
  <SitePage {...view('image', undefined, false, { frame: 'glow' })} {...shared} />
</Story>

<Story name="Image / Tilted Frame">
  <SitePage {...view('image', undefined, false, { frame: 'tilt' }, { decoration: 'glow' })} {...shared} />
</Story>

<Story name="Video">
  <SitePage {...view('video')} {...shared} />
</Story>

<Story name="Icon List">
  <SitePage {...view('icon-list')} {...shared} />
</Story>

<Story name="Icon List / Plain">
  <SitePage {...view('icon-list', 'plain')} {...shared} />
</Story>

<Story name="Icon List / Cards">
  <SitePage {...view('icon-list', 'cards')} {...shared} />
</Story>

<Story name="Icon List / Checks">
  <SitePage {...view('icon-list', 'checks')} {...shared} />
</Story>

<Story name="Eyebrow">
  <SitePage {...view('eyebrow')} {...shared} />
</Story>

<Story name="Hero">
  <SitePage {...view('hero')} {...shared} />
</Story>

<Story name="Hero / Split">
  <SitePage {...view('hero', 'split')} {...shared} />
</Story>

<Story name="Hero / Centered">
  <SitePage {...view('hero', 'centered')} {...shared} />
</Story>

<Story name="Hero / Image">
  <SitePage {...view('hero', 'image')} {...shared} />
</Story>

<Story name="Announcement">
  <SitePage {...view('announcement')} {...shared} />
</Story>

<Story name="Logo Strip">
  <SitePage {...view('logo-strip')} {...shared} />
</Story>

<Story name="Stats">
  <SitePage {...view('stats')} {...shared} />
</Story>

<Story name="Stats / Row">
  <SitePage {...view('stats', 'row')} {...shared} />
</Story>

<Story name="Stats / Cards">
  <SitePage {...view('stats', 'cards')} {...shared} />
</Story>

<Story name="Feature Grid">
  <SitePage {...view('feature-grid')} {...shared} />
</Story>

<Story name="Feature Grid / Cards">
  <SitePage {...view('feature-grid', 'cards')} {...shared} />
</Story>

<Story name="Feature Grid / Plain">
  <SitePage {...view('feature-grid', 'plain')} {...shared} />
</Story>

<Story name="Bento">
  <SitePage {...view('bento')} {...shared} />
</Story>

<Story name="Bento / Cards">
  <SitePage {...view('bento', 'cards')} {...shared} />
</Story>

<Story name="Bento / Glass">
  <SitePage {...view('bento', 'glass', false, {}, { background: 'dark', decoration: 'aurora' })} {...shared} />
</Story>

<Story name="Bento / Empty">
  <SitePage {...view('bento', undefined, false, { items: [] })} {...shared} />
</Story>

<Story name="Steps">
  <SitePage {...view('steps')} {...shared} />
</Story>

<Story name="Steps / Horizontal">
  <SitePage {...view('steps', 'horizontal')} {...shared} />
</Story>

<Story name="Steps / Vertical">
  <SitePage {...view('steps', 'vertical')} {...shared} />
</Story>

<Story name="Testimonials">
  <SitePage {...view('testimonials')} {...shared} />
</Story>

<Story name="Testimonials / Cards">
  <SitePage {...view('testimonials', 'cards')} {...shared} />
</Story>

<Story name="Testimonials / Wall">
  <SitePage {...view('testimonials', 'wall')} {...shared} />
</Story>

<Story name="Testimonials / Carousel">
  <SitePage {...view('testimonials', 'carousel')} {...shared} />
</Story>

<Story name="Testimonials / Single">
  <SitePage {...view('testimonials', 'single')} {...shared} />
</Story>

<Story name="Testimonials / Social">
  <SitePage {...view('testimonials', 'social')} {...shared} />
</Story>

<Story name="Faq">
  <SitePage {...view('faq')} {...shared} />
</Story>

<Story name="Faq / Stack">
  <SitePage {...view('faq', 'stack')} {...shared} />
</Story>

<Story name="Faq / Split">
  <SitePage {...view('faq', 'split')} {...shared} />
</Story>

<Story name="Cta Band">
  <SitePage {...view('cta-band')} {...shared} />
</Story>

<Story name="Pricing Table">
  <SitePage {...view('pricing-table')} {...shared} />
</Story>

<Story name="Comparison">
  <SitePage {...view('comparison')} {...shared} />
</Story>

<Story name="Team">
  <SitePage {...view('team')} {...shared} />
</Story>

<Story name="Form">
  <SitePage {...view('form')} {...shared} />
</Story>

<Story name="Embed">
  <SitePage {...view('embed')} {...shared} />
</Story>

<Story name="Html">
  <SitePage {...view('html')} {...shared} />
</Story>

<Story name="Course Grid">
  <SitePage {...view('course-grid')} {...shared} />
</Story>

<Story name="Course Grid / Grid">
  <SitePage {...view('course-grid', 'grid')} {...shared} />
</Story>

<Story name="Course Grid / List">
  <SitePage {...view('course-grid', 'list')} {...shared} />
</Story>

<Story name="Course Grid / Carousel">
  <SitePage {...view('course-grid', 'carousel')} {...shared} />
</Story>

<Story name="Course Catalog">
  <SitePage {...view('course-catalog')} {...shared} />
</Story>

<Story name="Course Catalog / Grid">
  <SitePage {...view('course-catalog', 'grid')} {...shared} />
</Story>

<Story name="Course Catalog / List">
  <SitePage {...view('course-catalog', 'list')} {...shared} />
</Story>

<Story name="Featured Course">
  <SitePage {...view('featured-course')} {...shared} />
</Story>

<Story name="Course Reviews">
  <SitePage {...view('course-reviews')} {...shared} />
</Story>

<Story name="Course Reviews / Cards">
  <SitePage {...view('course-reviews', 'cards')} {...shared} />
</Story>

<Story name="Course Reviews / Wall">
  <SitePage {...view('course-reviews', 'wall')} {...shared} />
</Story>

<Story name="Instructor Cards">
  <SitePage {...view('instructor-cards')} {...shared} />
</Story>

<Story name="Live Stats">
  <SitePage {...view('live-stats')} {...shared} />
</Story>

<Story name="Live Stats / Row">
  <SitePage {...view('live-stats', 'row')} {...shared} />
</Story>

<Story name="Live Stats / Cards">
  <SitePage {...view('live-stats', 'cards')} {...shared} />
</Story>

<Story name="Posts">
  <SitePage {...view('posts')} {...shared} />
</Story>

<Story name="Posts / Cards">
  <SitePage {...view('posts', 'cards')} {...shared} />
</Story>

<Story name="Posts / Joined">
  <SitePage {...view('posts', 'joined')} {...shared} />
</Story>

<Story name="Posts / List">
  <SitePage {...view('posts', 'list')} {...shared} />
</Story>

<Story name="Course Hero">
  <SitePage {...view('course-hero')} {...shared} />
</Story>

<Story name="Course Curriculum">
  <SitePage {...view('course-curriculum')} {...shared} />
</Story>

<Story name="Course Pricing">
  <SitePage {...view('course-pricing')} {...shared} />
</Story>

<Story name="Course Instructor">
  <SitePage {...view('course-instructor')} {...shared} />
</Story>

<Story name="Course Reviews Section">
  <SitePage {...view('course-reviews-section')} {...shared} />
</Story>

<Story name="Course Chips">
  <SitePage {...view('course-chips')} {...shared} />
</Story>

<Story name="Course Info">
  <SitePage {...view('course-info')} {...shared} />
</Story>

<Story name="Course Glance">
  <SitePage {...view('course-glance')} {...shared} />
</Story>

<Story name="Course Grid / Empty">
  <SitePage {...view('course-grid', undefined, true)} {...shared} />
</Story>

<Story name="Course Catalog / Empty">
  <SitePage {...view('course-catalog', undefined, true)} {...shared} />
</Story>

<Story name="Featured Course / Empty">
  <SitePage {...view('featured-course', undefined, true)} {...shared} />
</Story>

<Story name="Course Reviews / Empty">
  <SitePage {...view('course-reviews', undefined, true)} {...shared} />
</Story>

<Story name="Instructor Cards / Empty">
  <SitePage {...view('instructor-cards', undefined, true)} {...shared} />
</Story>

<Story name="Live Stats / Empty">
  <SitePage {...view('live-stats', undefined, true)} {...shared} />
</Story>

<Story name="Posts / Empty">
  <SitePage {...view('posts', undefined, true)} {...shared} />
</Story>

<Story name="Post Article">
  {#snippet children()}
    {#snippet article()}
      <SitePostArticle
        title="Five habits that keep a cohort moving"
        bodyHtml={articleBody}
        cover={{ url: uptrailPosts[0]?.cover ?? '', alt: '' }}
        publishedAt="2026-11-01T10:00:00.000Z"
        authorName="Ada Okafor"
        readMinutes={4}
        tags={articleTags}
        related={articleRelated}
        postsHref="/blog"
      />
    {/snippet}
    <SitePage {...view('heading')} {...shared} main={article} />
  {/snippet}
</Story>

<Story name="Post Article / No cover, no related">
  {#snippet children()}
    {#snippet article()}
      <SitePostArticle title="A short note" bodyHtml={articleBody} readMinutes={1} />
    {/snippet}
    <SitePage {...view('heading')} {...shared} main={article} />
  {/snippet}
</Story>
