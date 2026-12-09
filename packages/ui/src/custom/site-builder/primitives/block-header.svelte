<script lang="ts">
  import { cn } from '../../../tools';
  import { getSiteRenderContext } from '../context';
  import InlineText from './inline-text.svelte';

  interface Props {
    eyebrow?: string;
    title?: string;
    subtitle?: string;
    align?: 'left' | 'center' | 'right';
    level?: 1 | 2 | 3;
    sizeClass?: string;
    titleClass?: string;
    class?: string;
  }

  let {
    eyebrow,
    title,
    subtitle,
    align = 'left',
    level = 2,
    sizeClass = 'ui:text-3xl ui:@[768px]:text-4xl',
    titleClass = '',
    class: className = ''
  }: Props = $props();

  const ctx = getSiteRenderContext();
  const t = $derived(ctx.tokens);

  const alignClass = $derived(
    align === 'center'
      ? 'ui:items-center ui:text-center ui:mx-auto'
      : align === 'right'
        ? 'ui:items-end ui:text-right ui:ml-auto'
        : 'ui:items-start ui:text-left'
  );
  const eyebrowText = $derived(eyebrow?.trim() ?? '');
  const titleText = $derived(ctx.text(title, 'placeholderTitle'));
  const subtitleText = $derived(subtitle?.trim() ?? '');
</script>

{#if eyebrowText || titleText || subtitleText}
  <header class={cn('ui:flex ui:flex-col ui:gap-3', alignClass, className)}>
    {#if eyebrowText}
      <p class={t.eyebrow}>{eyebrowText}</p>
    {/if}
    {#if titleText}
      <svelte:element this={'h' + level} class={cn(t.title, sizeClass, titleClass)}>
        <InlineText text={titleText} />
      </svelte:element>
    {/if}
    {#if subtitleText}
      <p class={t.subtitle}>{subtitleText}</p>
    {/if}
  </header>
{/if}
