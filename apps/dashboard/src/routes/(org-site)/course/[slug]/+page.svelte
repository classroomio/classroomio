<script lang="ts">
  import { page } from '$app/state';

  import { CourseLandingPage } from '$features/ui';
  import { PoweredBy } from '$features/ui';
  import { toLandingHeroVideo } from '$features/ui/hero-video/utils';

  let { data } = $props();

  const orgName = $derived(data.org?.name ?? data.course?.org?.name ?? 'ClassroomIO');
  const courseImage = $derived(data.course?.bannerImage || '');
  const heroVideo = $derived(toLandingHeroVideo(data.course?.heroVideo));

  const courseJsonLd = $derived.by(() => {
    if (!data.course) return null;

    const schema = {
      '@context': 'https://schema.org',
      '@type': 'Course',
      name: data.course.title,
      description: data.course.description || '',
      provider: {
        '@type': 'Organization',
        name: orgName
      },
      url: page.url.href,
      ...(courseImage ? { image: courseImage } : {})
    };

    return JSON.stringify(schema).replace(/</g, '\\u003c');
  });
</script>

<svelte:head>
  {#if courseJsonLd}
    {@html `<script type="application/ld+json">${courseJsonLd}</script>`}
  {/if}
</svelte:head>

{#if data.course}
  <PoweredBy />
  <CourseLandingPage
    courseData={data.course}
    org={data.org}
    themeComponent={data.themeComponent}
    {heroVideo}
    helpSite={data.org?.helpSite}
  />
{/if}
