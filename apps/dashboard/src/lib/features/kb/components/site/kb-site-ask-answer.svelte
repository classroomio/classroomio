<script lang="ts">
  import SparklesIcon from '@lucide/svelte/icons/sparkles';
  import { goto } from '$app/navigation';
  import { t } from '$lib/utils/functions/translations';
  import type { KbAskApi } from '../../api/kb-ask.svelte';
  import type { KbAskAnswerPage } from '../../utils/types';
  import KbAskAnswerText from '../kb-ask-answer-text.svelte';

  type Props = {
    askApi: KbAskApi;
    orgName: string;
    basePath: string;
    onNavigate?: () => void;
  };

  let { askApi, orgName, basePath, onNavigate }: Props = $props();

  const CITE_CLASS =
    'mx-0.5 inline-flex size-4 items-center justify-center rounded bg-[var(--landing-card-soft)] align-[1px] text-[10px] font-semibold text-[var(--landing-fg)] ring-1 ring-[var(--landing-border)] hover:bg-[var(--landing-accent)] hover:text-[var(--landing-accent-fg)]';

  const answer = $derived(askApi.answer);

  function pageHref(kbPage: KbAskAnswerPage) {
    return `${basePath}/${kbPage.slug}`;
  }

  function openCitation(sourceIndex: number) {
    const kbPage = answer?.sources[sourceIndex];
    if (!kbPage) return;

    onNavigate?.();
    void goto(pageHref(kbPage));
  }
</script>

<div class="px-4 pt-3 pb-2" data-testid="kb-site-ask-answer" aria-live="polite">
  <p class="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[var(--landing-fg-muted)]">
    <SparklesIcon class="custom size-3.5" />
    <span class="truncate">{askApi.question}</span>
  </p>
  {#if askApi.error}
    <p class="text-sm leading-relaxed text-[var(--landing-fg)]">{$t('kb.site.ask.error')}</p>
  {:else if !answer}
    <div class="flex h-6 items-center gap-1" role="status" aria-label={$t('kb.site.ask.thinking')}>
      {#each [0, 1, 2] as dot (dot)}
        <span
          class="size-1.5 animate-bounce rounded-full bg-[var(--landing-fg-muted)]"
          style:animation-delay={`${dot * 150}ms`}
        ></span>
      {/each}
    </div>
  {:else if answer.answered && answer.answer}
    <p class="text-sm leading-relaxed text-[var(--landing-fg)]">
      <KbAskAnswerText
        answer={answer.answer}
        sourceCount={answer.sources.length}
        citeClass={CITE_CLASS}
        onCite={openCitation}
      />
    </p>
  {:else}
    <p class="text-sm leading-relaxed text-[var(--landing-fg)]">{$t('kb.site.ask.no_answer', { name: orgName })}</p>
    {#if answer.supportUrl}
      <p class="mt-2 text-sm text-[var(--landing-fg-muted)]">
        <a
          href={answer.supportUrl}
          target="_blank"
          rel="noopener noreferrer"
          class="font-medium text-[var(--landing-accent)] underline underline-offset-2"
          >{$t('kb.site.ask.contact_support')}</a
        >
        {$t('kb.site.ask.contact_support_hint')}
      </p>
    {/if}
  {/if}
</div>

{#if answer?.answered && answer.sources.length > 0}
  <p class="px-4 pt-1 pb-1 text-xs font-medium text-[var(--landing-fg-muted)]">{$t('kb.site.ask.sources')}</p>
  {#each answer.sources as kbPage, sourceIndex (kbPage.id)}
    <a
      href={pageHref(kbPage)}
      data-kb-link={kbPage.slug}
      class="flex items-center gap-2.5 px-4 py-2 text-sm text-[var(--landing-fg)] hover:bg-[var(--landing-card-soft)]"
      onclick={onNavigate}
    >
      <span class={CITE_CLASS}>{sourceIndex + 1}</span>
      <span class="truncate">{kbPage.title}</span>
    </a>
  {/each}
{/if}
