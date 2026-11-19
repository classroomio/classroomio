<script module>
  import { defineMeta } from '@storybook/addon-svelte-csf';
  import {
    SitePage,
    uptrailChrome,
    uptrailCourseTemplate,
    uptrailHomeDocument,
    uptrailRenderData,
    uptrailTheme,
    uptrailThemeHomeDocument,
    createUptrailCoursePage
  } from '@cio/ui/custom/site-builder';

  const { Story } = defineMeta({
    title: 'Templates/Site Builder/Pages',
    parameters: {
      layout: 'fullscreen'
    },
    tags: ['autodocs']
  });

  const themedPresets = [
    { name: 'Quartz', preset: 'quartz' },
    { name: 'Terminal', preset: 'terminal' },
    { name: 'Editorial', preset: 'editorial' },
    { name: 'Minimal', preset: 'minimal' },
    { name: 'Bold', preset: 'bold' },
    { name: 'Classic', preset: 'classic' },
    { name: 'SaaS', preset: 'saas' },
    { name: 'Tech', preset: 'tech' },
    { name: 'Studio', preset: 'studio' },
    { name: 'Corporate', preset: 'corporate' },
    { name: 'Vibrant', preset: 'vibrant' }
  ];

  const coursePage = createUptrailCoursePage();
</script>

<Story name="Uptrail home (custom theme)">
  <SitePage
    document={uptrailHomeDocument}
    chrome={uptrailChrome}
    theme={uptrailTheme}
    data={uptrailRenderData}
    orgName="Uptrail"
    disableLinks
  />
</Story>

{#each themedPresets as item (item.preset)}
  <Story name={`Uptrail home / ${item.name}`}>
    <SitePage
      document={uptrailThemeHomeDocument}
      chrome={uptrailChrome}
      theme={{ preset: item.preset, overrides: {} }}
      data={uptrailRenderData}
      orgName="Uptrail"
      disableLinks
    />
  </Story>
{/each}

<Story name="Course page">
  <SitePage
    document={coursePage}
    chrome={uptrailChrome}
    theme={uptrailTheme}
    course={uptrailCourseTemplate}
    orgName="Uptrail"
    disableLinks
  />
</Story>
