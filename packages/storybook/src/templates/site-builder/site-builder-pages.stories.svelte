<script module>
  import { defineMeta } from '@storybook/addon-svelte-csf';
  import {
    SitePage,
    createUptrailCoursePage,
    uptrailChrome,
    uptrailCourseTemplate,
    uptrailHomeDocument,
    uptrailRenderData,
    uptrailTheme,
    uptrailThemeHomeDocument
  } from '@cio/ui/custom/site-builder';

  const { Story } = defineMeta({
    title: 'Templates/Site Builder/Pages',
    parameters: {
      layout: 'fullscreen'
    },
    tags: ['autodocs']
  });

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

<Story name="Uptrail home / Quartz">
  <SitePage
    document={uptrailThemeHomeDocument}
    chrome={uptrailChrome}
    theme={{ preset: 'quartz', overrides: {} }}
    data={uptrailRenderData}
    orgName="Uptrail"
    disableLinks
  />
</Story>

<Story name="Uptrail home / Terminal">
  <SitePage
    document={uptrailThemeHomeDocument}
    chrome={uptrailChrome}
    theme={{ preset: 'terminal', overrides: {} }}
    data={uptrailRenderData}
    orgName="Uptrail"
    disableLinks
  />
</Story>

<Story name="Uptrail home / Editorial">
  <SitePage
    document={uptrailThemeHomeDocument}
    chrome={uptrailChrome}
    theme={{ preset: 'editorial', overrides: {} }}
    data={uptrailRenderData}
    orgName="Uptrail"
    disableLinks
  />
</Story>

<Story name="Uptrail home / Minimal">
  <SitePage
    document={uptrailThemeHomeDocument}
    chrome={uptrailChrome}
    theme={{ preset: 'minimal', overrides: {} }}
    data={uptrailRenderData}
    orgName="Uptrail"
    disableLinks
  />
</Story>

<Story name="Uptrail home / Bold">
  <SitePage
    document={uptrailThemeHomeDocument}
    chrome={uptrailChrome}
    theme={{ preset: 'bold', overrides: {} }}
    data={uptrailRenderData}
    orgName="Uptrail"
    disableLinks
  />
</Story>

<Story name="Uptrail home / Classic">
  <SitePage
    document={uptrailThemeHomeDocument}
    chrome={uptrailChrome}
    theme={{ preset: 'classic', overrides: {} }}
    data={uptrailRenderData}
    orgName="Uptrail"
    disableLinks
  />
</Story>

<Story name="Uptrail home / SaaS">
  <SitePage
    document={uptrailThemeHomeDocument}
    chrome={uptrailChrome}
    theme={{ preset: 'saas', overrides: {} }}
    data={uptrailRenderData}
    orgName="Uptrail"
    disableLinks
  />
</Story>

<Story name="Uptrail home / Tech">
  <SitePage
    document={uptrailThemeHomeDocument}
    chrome={uptrailChrome}
    theme={{ preset: 'tech', overrides: {} }}
    data={uptrailRenderData}
    orgName="Uptrail"
    disableLinks
  />
</Story>

<Story name="Uptrail home / Studio">
  <SitePage
    document={uptrailThemeHomeDocument}
    chrome={uptrailChrome}
    theme={{ preset: 'studio', overrides: {} }}
    data={uptrailRenderData}
    orgName="Uptrail"
    disableLinks
  />
</Story>

<Story name="Uptrail home / Corporate">
  <SitePage
    document={uptrailThemeHomeDocument}
    chrome={uptrailChrome}
    theme={{ preset: 'corporate', overrides: {} }}
    data={uptrailRenderData}
    orgName="Uptrail"
    disableLinks
  />
</Story>

<Story name="Uptrail home / Vibrant">
  <SitePage
    document={uptrailThemeHomeDocument}
    chrome={uptrailChrome}
    theme={{ preset: 'vibrant', overrides: {} }}
    data={uptrailRenderData}
    orgName="Uptrail"
    disableLinks
  />
</Story>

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
