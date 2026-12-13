<script lang="ts">
  import type { OrgLandingPageProps } from '../types';
  import type { Snippet } from 'svelte';
  import SecondaryActionButton from '../secondary-action-button.svelte';
  import CoursePrimaryAction from '../course-primary-action.svelte';
  import { DotPattern } from '../../animation/dot-pattern';
  import { ShinnyText } from '../../animation/shinny-text';
  import EditableLandingSection from '../editable-section.svelte';
  import LandingHeroVideo from '../landing-hero-video.svelte';

  interface Props {
    hero: OrgLandingPageProps['hero'];
    navigation: Snippet;
    showActions?: boolean;
    compact?: boolean;
    children?: Snippet;
  }

  let { hero, navigation, showActions = true, compact = false, children }: Props = $props();

  const heroGradientBackground = `
    radial-gradient(
      circle at top center,
      color-mix(in oklab, var(--landing-accent) 24%, transparent) 0%,
      transparent 58%
    ),
    linear-gradient(
      135deg,
      color-mix(in oklab, var(--landing-accent) 12%, var(--landing-bg)) 0%,
      color-mix(in oklab, var(--landing-accent) 6%, var(--landing-bg)) 48%,
      var(--landing-bg) 100%
    )
  `;
</script>

<EditableLandingSection sectionKey="hero">
  <section
    class="ui:relative ui:overflow-hidden ui:px-4 ui:pt-4 {compact ? 'ui:pb-8 ui:md:pb-12' : 'ui:pb-16 ui:md:pb-24'}"
    style={`background: ${heroGradientBackground};`}
  >
    <DotPattern class="ui:opacity-[0.08]" />
    <div class="ui:relative ui:max-w-[1320px] ui:mx-auto">
      {@render navigation()}
    </div>

    <div class="ui:relative {compact ? 'ui:py-10' : 'ui:py-20'} ui:text-center ui:max-w-4xl ui:mx-auto">
      <h1 class="ui:text-5xl ui:md:text-6xl ui:font-semibold ui:tracking-tight ui:mb-6">{hero.heading}</h1>
      <ShinnyText
        shimmerWidth={120}
        class="ui:text-xl ui:mb-10 ui:max-w-2xl ui:mx-auto ui:font-light ui:text-[var(--landing-fg)]/72"
      >
        {hero.subheading}
      </ShinnyText>
      {#if children}
        <div class="ui:flex ui:justify-center ui:w-full ui:mb-8">{@render children()}</div>
      {/if}
      {#if showActions}
        <div class="ui:flex ui:items-center ui:justify-center ui:gap-4">
          <CoursePrimaryAction action={hero.primaryAction} size="lg" class="ui:rounded-full" />
          {#if hero.secondaryAction}
            <SecondaryActionButton
              href={hero.secondaryAction.href}
              label={hero.secondaryAction.label}
              variant="minimal"
            />
          {/if}
        </div>
      {/if}
      {#if hero.video}
        <div class="ui:mt-12 ui:max-w-3xl ui:mx-auto">
          <LandingHeroVideo video={hero.video} class="ui:rounded-xl" />
        </div>
      {:else if hero.image}
        <div class="ui:mt-12 ui:max-w-3xl ui:mx-auto">
          <img
            src={hero.image}
            alt=""
            class="ui:w-full ui:h-auto ui:rounded-xl ui:border ui:border-[var(--landing-border)]"
          />
        </div>
      {/if}
    </div>
  </section>
</EditableLandingSection>
