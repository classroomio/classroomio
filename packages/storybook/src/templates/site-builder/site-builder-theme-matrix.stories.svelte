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

  const presets = [
    'minimal',
    'bold',
    'classic',
    'saas',
    'tech',
    'studio',
    'corporate',
    'terminal',
    'editorial',
    'vibrant',
    'quartz'
  ];
  const showcaseTypes = ['heading', 'feature-grid', 'testimonials', 'faq', 'pricing-table', 'cta-band', 'course-grid'];
  const bareChrome = {
    ...uptrailChrome,
    header: { ...uptrailChrome.header, items: [] },
    announcement: undefined,
    cookieBanner: undefined,
    floatingContact: undefined
  };

  const showcase = createBlocksShowcase(showcaseTypes);
</script>

{#each presets as preset (preset)}
  <Story name={preset}>
    <SitePage
      document={showcase.document}
      chrome={bareChrome}
      theme={{ preset, overrides: {} }}
      data={showcase.data}
      disableLinks
    />
  </Story>
{/each}
