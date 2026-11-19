<script module>
  import { defineMeta } from '@storybook/addon-svelte-csf';
  import { SitePage, createBlocksShowcase, uptrailChrome } from '@cio/ui/custom/site-builder';

  const { Story } = defineMeta({
    title: 'Templates/Site Builder/Theme x Block',
    parameters: {
      layout: 'fullscreen'
    },
    tags: ['autodocs']
  });

  const showcase = createBlocksShowcase([
    'heading',
    'feature-grid',
    'testimonials',
    'faq',
    'pricing-table',
    'cta-band',
    'course-grid'
  ]);

  const bareChrome = {
    ...uptrailChrome,
    header: { ...uptrailChrome.header, items: [] },
    announcement: undefined,
    cookieBanner: undefined,
    floatingContact: undefined
  };
</script>

<Story name="Quartz">
  <SitePage
    document={showcase.document}
    chrome={bareChrome}
    theme={{ preset: 'quartz', overrides: {} }}
    data={showcase.data}
    disableLinks
  />
</Story>

<Story name="Terminal">
  <SitePage
    document={showcase.document}
    chrome={bareChrome}
    theme={{ preset: 'terminal', overrides: {} }}
    data={showcase.data}
    disableLinks
  />
</Story>

<Story name="Editorial">
  <SitePage
    document={showcase.document}
    chrome={bareChrome}
    theme={{ preset: 'editorial', overrides: {} }}
    data={showcase.data}
    disableLinks
  />
</Story>

<Story name="Minimal">
  <SitePage
    document={showcase.document}
    chrome={bareChrome}
    theme={{ preset: 'minimal', overrides: {} }}
    data={showcase.data}
    disableLinks
  />
</Story>

<Story name="Bold">
  <SitePage
    document={showcase.document}
    chrome={bareChrome}
    theme={{ preset: 'bold', overrides: {} }}
    data={showcase.data}
    disableLinks
  />
</Story>

<Story name="Classic">
  <SitePage
    document={showcase.document}
    chrome={bareChrome}
    theme={{ preset: 'classic', overrides: {} }}
    data={showcase.data}
    disableLinks
  />
</Story>

<Story name="SaaS">
  <SitePage
    document={showcase.document}
    chrome={bareChrome}
    theme={{ preset: 'saas', overrides: {} }}
    data={showcase.data}
    disableLinks
  />
</Story>

<Story name="Tech">
  <SitePage
    document={showcase.document}
    chrome={bareChrome}
    theme={{ preset: 'tech', overrides: {} }}
    data={showcase.data}
    disableLinks
  />
</Story>

<Story name="Studio">
  <SitePage
    document={showcase.document}
    chrome={bareChrome}
    theme={{ preset: 'studio', overrides: {} }}
    data={showcase.data}
    disableLinks
  />
</Story>

<Story name="Corporate">
  <SitePage
    document={showcase.document}
    chrome={bareChrome}
    theme={{ preset: 'corporate', overrides: {} }}
    data={showcase.data}
    disableLinks
  />
</Story>

<Story name="Vibrant">
  <SitePage
    document={showcase.document}
    chrome={bareChrome}
    theme={{ preset: 'vibrant', overrides: {} }}
    data={showcase.data}
    disableLinks
  />
</Story>
