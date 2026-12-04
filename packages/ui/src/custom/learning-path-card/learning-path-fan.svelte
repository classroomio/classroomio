<script lang="ts">
  import { DEFAULT_COURSE_BANNER_IMAGE } from '../course-card/constants';
  import { FAN_SLOT_CLASSES, type getFanLayout } from './fan';

  interface Props {
    layout: ReturnType<typeof getFanLayout>;
    moreCoursesLabel: string;
    addFirstCourseLabel: string;
    /** Classes for the paper surface of leaves and underlay sheets. */
    surfaceClass?: string;
    /** Inline style for the paper surface, for themes that set colors through CSS variables. */
    surfaceStyle?: string;
    accentClass?: string;
    accentStyle?: string;
  }

  let {
    layout,
    moreCoursesLabel,
    addFirstCourseLabel,
    surfaceClass = 'ui:border-border ui:bg-card',
    surfaceStyle,
    accentClass = 'ui:border-primary ui:bg-primary ui:text-primary-foreground',
    accentStyle
  }: Props = $props();

  const leafBase =
    'ui:pointer-events-none ui:absolute ui:top-2 ui:left-[calc((100%-min(280px,78.6%))/2)] ui:z-[2] ui:box-border ui:h-[170px] ui:w-[min(280px,78.6%)] ui:origin-bottom ui:rounded-[10px] ui:border ui:p-1.5 ui:opacity-0 ui:shadow-md ui:transition-[translate,rotate,opacity] ui:duration-500 ui:ease-[cubic-bezier(0.34,1.4,0.64,1)] ui:group-hover/stack:opacity-100 ui:group-focus-within/stack:opacity-100 ui:motion-reduce:transition-none';
  const sheetBase =
    'ui:pointer-events-none ui:absolute ui:inset-0 ui:rounded-sm ui:border ui:transition-[translate,border-color] ui:duration-500 ui:ease-[cubic-bezier(0.22,1,0.36,1)]';
</script>

{#each layout.covers as course, index (index)}
  <div
    class="{leafBase} {surfaceClass} {FAN_SLOT_CLASSES[layout.slots[index]]}"
    style={surfaceStyle}
    aria-hidden="true"
  >
    <img
      src={course.coverImage || DEFAULT_COURSE_BANNER_IMAGE}
      alt=""
      loading="lazy"
      class="ui:block ui:h-[132px] ui:w-full ui:rounded-md ui:object-cover"
    />
    <span
      class="ui:absolute ui:top-2.5 ui:left-2.5 ui:rounded-[5px] ui:px-[7px] ui:py-[3px] ui:text-[11px] ui:leading-[14px] ui:font-semibold {surfaceClass}"
      style={surfaceStyle}
    >
      {index + 1}
    </span>
  </div>
{/each}

{#if layout.hasMoreTile}
  <div
    class="{leafBase} {accentClass} ui:pt-2.5 ui:text-center {FAN_SLOT_CLASSES[layout.slots[layout.slots.length - 1]]}"
    style={accentStyle}
    aria-hidden="true"
  >
    <span class="ui:block ui:text-[22px] ui:leading-[26px] ui:font-bold">+{layout.hiddenCount}</span>
    <span class="ui:block ui:text-[11px] ui:opacity-80">{moreCoursesLabel}</span>
  </div>
{/if}

{#if layout.showAddFirstCourse}
  <div
    class="{leafBase} ui:flex ui:items-start ui:justify-center ui:border-[1.5px] ui:border-dashed ui:border-primary ui:bg-primary/10 ui:pt-2.5 ui:text-[11px] ui:font-semibold ui:text-primary ui:group-hover/stack:-translate-y-[72px] ui:group-focus-within/stack:-translate-y-[72px]"
    aria-hidden="true"
  >
    {addFirstCourseLabel}
  </div>
{/if}

{#if layout.underlayCount > 1}
  <div
    class="{sheetBase} {surfaceClass} ui:-translate-x-3 ui:translate-y-3 ui:group-hover/stack:translate-y-[26px] ui:group-focus-within/stack:translate-y-[26px]"
    style={surfaceStyle}
    aria-hidden="true"
  ></div>
{/if}
{#if layout.underlayCount > 0}
  <div
    class="{sheetBase} {surfaceClass} ui:-translate-x-1.5 ui:translate-y-1.5 ui:group-hover/stack:translate-y-3.5 ui:group-hover/stack:border-primary/65 ui:group-focus-within/stack:translate-y-3.5"
    style={surfaceStyle}
    aria-hidden="true"
  ></div>
{/if}
