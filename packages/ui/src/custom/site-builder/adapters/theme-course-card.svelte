<script lang="ts">
  import type { CourseItem } from '../../org-landing-page/types';
  import { getSiteRenderContext } from '../context';
  import { THEME_COMPONENTS } from './theme-components';

  let { course, index = 0 }: { course: CourseItem; index?: number } = $props();

  const ctx = getSiteRenderContext();

  const Card = $derived(THEME_COMPONENTS[ctx.theme].courseCard);
</script>

<Card {course} {index} disableCourseLinks={ctx.disableLinks} labels={ctx.landingLabels} />
