<script lang="ts">
  import { TextareaField } from '@cio/ui/custom/textarea-field';
  import { InputField } from '@cio/ui/custom/input-field';
  import { Button } from '@cio/ui/base/button';
  import AIGenerateButton from '$features/agent/components/ai-generate-button.svelte';
  import { handleOpenWidget } from '../../store';
  import { t } from '$lib/utils/functions/translations';
  import { getCourseHeroVideo, type THeroVideo } from '@cio/utils/validation/media';
  import HeroVideoField from '$features/ui/hero-video/hero-video-field.svelte';

  let { course = $bindable(), markDirty } = $props();

  function setHeroVideo(video: THeroVideo | null) {
    course.metadata.heroVideo = video;
    course.metadata.videoUrl = '';
    markDirty?.();
  }

  function widgetControl() {
    $handleOpenWidget.open = !$handleOpenWidget.open;
  }
</script>

<InputField
  className="mt-5"
  labelClassName="font-bold"
  label={$t('course.navItem.landing_page.editor.header_form.title')}
  bind:value={course.title}
  onInput={markDirty}
>
  {#snippet labelAction()}
    <AIGenerateButton
      courseId={course.id}
      context="the title field on the landing page for an online course"
      onInsert={(text) => {
        course.title = text;
        markDirty?.();
      }}
    />
  {/snippet}
</InputField>

<TextareaField
  label={$t('course.navItem.landing_page.editor.header_form.description')}
  bind:value={course.description}
  rows={6}
  className="mt-5"
  labelClassName="font-bold"
  oninput={markDirty}
>
  {#snippet labelAction()}
    <AIGenerateButton
      courseId={course.id}
      context={`the short description on the landing page of a course${course.title ? ` called "${course.title}"` : ''}`}
      onInsert={(text) => {
        course.description = text;
        markDirty?.();
      }}
    />
  {/snippet}
</TextareaField>

<HeroVideoField class="mt-7" video={getCourseHeroVideo(course.metadata)} onChange={setHeroVideo} />
<div class="mt-7">
  <p class="mb-3 font-bold">{$t('course.navItem.landing_page.editor.header_form.replace_cover')}</p>

  {#if course.bannerImage}
    <div class="ui:border-border mb-3 overflow-hidden rounded-md border">
      <img
        src={course.bannerImage}
        alt={course.bannerImageAlt?.trim() || course.title || ''}
        class="block aspect-video w-full object-cover"
      />
    </div>
  {:else}
    <div
      class="ui:border-border ui:bg-muted ui:text-muted-foreground mb-3 flex aspect-video w-full items-center justify-center rounded-md border border-dashed text-xs"
    >
      {$t('course.navItem.landing_page.editor.header_form.no_cover')}
    </div>
  {/if}

  <div class="flex gap-2">
    <Button variant="outline" onclick={widgetControl}>
      {$t('course.navItem.landing_page.editor.header_form.replace')}
    </Button>
    {#if course.bannerImage}
      <Button
        variant="outline"
        onclick={() => {
          course.bannerImage = '';
          markDirty?.();
        }}
      >
        {$t('course.navItem.landing_page.editor.header_form.remove')}
      </Button>
    {/if}
  </div>
</div>
