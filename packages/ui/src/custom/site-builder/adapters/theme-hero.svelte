<script lang="ts">
  import type { TSiteHeroBlockProps } from '@cio/utils/validation/site';
  import type { LandingPageHero } from '../../org-landing-page/types';
  import { getSiteRenderContext } from '../context';
  import { stripInlineText } from '../primitives/inline-text';
  import { THEME_COMPONENTS } from './theme-components';

  let { id, props }: { id: string; props: TSiteHeroBlockProps } = $props();

  const ctx = getSiteRenderContext();

  const Hero = $derived(THEME_COMPONENTS[ctx.theme].hero);
  const buttons = $derived(props.buttons ?? []);
  const hero = $derived<LandingPageHero>({
    heading: stripInlineText(ctx.text(props.title, 'placeholderTitle')),
    subheading: props.text ?? '',
    primaryAction: { label: buttons[0]?.label ?? '', href: ctx.href(buttons[0]?.link) },
    secondaryAction: buttons[1] ? { label: buttons[1].label, href: ctx.href(buttons[1].link) ?? '#' } : undefined,
    image: props.image?.url,
    stats: (props.stats ?? []).map((stat) => ({ label: stat.label, value: stat.value })),
    eyebrow: props.eyebrow ?? ''
  });

  const extraProps = $derived.by(() => {
    const courses = ctx.siteCourses;
    const labels = ctx.landingLabels;

    switch (ctx.theme) {
      case 'studio':
        return { courses };
      case 'terminal':
        return { orgName: ctx.orgName, courses, labels };
      case 'corporate':
        return { orgName: ctx.orgName };
      case 'editorial':
        return { courses, labels, showFeaturedCourse: courses.length > 0 };
      case 'vibrant':
        return { labels };
      default:
        return {};
    }
  });

  const navigation = $derived(ctx.heroNavigationBlockId === id ? ctx.heroNavigation : undefined);
</script>

{#snippet noNavigation()}{/snippet}

<Hero {hero} {...extraProps} showActions={buttons.length > 0} navigation={navigation ?? noNavigation} />
