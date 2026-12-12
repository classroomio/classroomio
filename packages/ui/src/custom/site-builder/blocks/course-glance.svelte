<script lang="ts">
  import { cn } from '../../../tools';
  import LandingButton from '../../org-landing-page/landing-button.svelte';
  import { getSiteRenderContext } from '../context';
  import type { SiteBlockProps } from '../types';
  import Missing from './course-template-missing.svelte';

  let { props }: SiteBlockProps<'course-glance'> = $props();

  const ctx = getSiteRenderContext();
  const t = $derived(ctx.tokens);

  const course = $derived(ctx.course);
  const labelKey = {
    type: 'glanceType',
    level: 'glanceLevel',
    duration: 'glanceDuration',
    lessons: 'glanceLessons',
    students: 'glanceStudents',
    certificate: 'glanceCertificate'
  } as const;
  const rows = $derived(
    (props.facts ?? [])
      .filter((fact) => course?.facts?.[fact])
      .map((fact) => ({ fact, label: ctx.label(labelKey[fact]), value: course?.facts?.[fact] as string }))
  );
  const price = $derived.by(() => {
    const pricing = course?.pricing;
    if (!pricing || !pricing.cost) return ctx.label('free');

    return new Intl.NumberFormat('en-US', { style: 'currency', currency: pricing.currency || 'USD' }).format(
      pricing.cost
    );
  });
</script>

{#if course}
  <aside class={cn(t.card, 'ui:flex ui:flex-col ui:gap-5', props.sticky && 'ui:sticky ui:top-24')}>
    <p class={cn(t.statValue, 'ui:text-3xl')}>{price}</p>
    <dl class="ui:m-0 ui:flex ui:flex-col ui:gap-3">
      {#each rows as row (row.fact)}
        <div
          class="ui:flex ui:items-center ui:justify-between ui:gap-4 ui:border-b ui:border-[var(--landing-border)] ui:pb-3 ui:text-sm ui:last:border-0"
        >
          <dt class="ui:text-[var(--landing-fg-muted)]">{row.label}</dt>
          <dd class="ui:m-0 ui:font-medium ui:text-[var(--landing-fg)]">{row.value}</dd>
        </div>
      {/each}
    </dl>
    <LandingButton
      size="lg"
      href={course.pricing.ctaHref}
      onclick={course.pricing.ctaOnclick}
      disabled={course.pricing.ctaDisabled}
      class="ui:w-full"
    >
      {props.ctaLabel?.trim() || course.pricing.ctaLabel || ctx.label('glanceEnroll')}
    </LandingButton>
  </aside>
{:else}
  <Missing />
{/if}
