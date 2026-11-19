<script module>
  import { defineMeta } from '@storybook/addon-svelte-csf';
  import {
    BLOCK_SAMPLES,
    SITE_BLOCK_COMPONENTS,
    SitePage,
    singleBlockDocument,
    uptrailChrome,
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
  const blockTypes = Object.keys(BLOCK_SAMPLES);
  const dataBlockTypes = blockTypes.filter((type) => BLOCK_SAMPLES[type].data);
  const bareChrome = {
    ...uptrailChrome,
    header: { ...uptrailChrome.header, items: [] },
    announcement: undefined,
    cookieBanner: undefined,
    floatingContact: undefined
  };

  const documentFor = (type, variant) =>
    singleBlockDocument(type, BLOCK_SAMPLES[type].props, { id: BLOCK_ID, variant });
  const dataFor = (type) => ({ [BLOCK_ID]: BLOCK_SAMPLES[type].data });
  const variantsFor = (type) => SITE_BLOCK_COMPONENTS[type]?.variants ?? [];
</script>

{#snippet block(type, variant, data)}
  <SitePage document={documentFor(type, variant)} chrome={bareChrome} theme={uptrailTheme} {data} disableLinks />
{/snippet}

{#each blockTypes as type (type)}
  <Story name={type}>
    {@render block(type, undefined, dataFor(type))}
  </Story>

  {#each variantsFor(type) as variant (variant)}
    <Story name={`${type} / ${variant}`}>
      {@render block(type, variant, dataFor(type))}
    </Story>
  {/each}
{/each}

{#each dataBlockTypes as type (type)}
  <Story name={`${type} / empty`}>
    {@render block(type, undefined, {})}
  </Story>
{/each}
