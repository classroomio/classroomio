<script lang="ts">
  import { onMount } from 'svelte';
  import { writable, get } from 'svelte/store';

  import { defaultAiTutorSettings, type AiTutorSettings } from '@cio/ai-assistant/tutor-config';
  import { IS_DIG_DEEPER_ENABLED } from '@cio/utils/constants/lesson-video';

  import * as Page from '@cio/ui/base/page';
  import * as Field from '@cio/ui/base/field';
  import { Switch } from '@cio/ui/base/switch';
  import { Label } from '@cio/ui/base/label';
  import { IS_AI_ENABLED } from '$lib/utils/constants/ai';
  import { t } from '$lib/utils/functions/translations';
  import { AttentionHighlight, UnsavedChanges } from '$features/ui';
  import { CourseDigDeeper } from '$features/lesson-video';
  import { aiTutorApi } from '../api/ai-tutor.svelte';
  import TutorSettingsForm from '../components/tutor-settings-form.svelte';

  interface Props {
    courseId: string;
  }

  let { courseId }: Props = $props();

  const formStore = writable<AiTutorSettings>({ ...defaultAiTutorSettings });
  let inheritFromOrg = $state(true);
  let initialized = $state(false);
  let savedStateSnapshot = $state('');

  const currentStateSnapshot = $derived(
    JSON.stringify({
      inheritFromOrg,
      settings: $formStore
    })
  );

  const hasUnsavedChanges = $derived(
    initialized && savedStateSnapshot !== '' && currentStateSnapshot !== savedStateSnapshot
  );

  function captureSavedSnapshot() {
    savedStateSnapshot = currentStateSnapshot;
  }

  onMount(async () => {
    await aiTutorApi.fetchCourseSettings(courseId);
    const view = aiTutorApi.courseSettings;

    if (view) {
      formStore.set(view.effective ?? defaultAiTutorSettings);
      inheritFromOrg = view.override == null || view.override.inheritFromOrg !== false;
    }

    captureSavedSnapshot();
    initialized = true;
  });

  async function handleSave() {
    if (inheritFromOrg) {
      await aiTutorApi.updateCourseSettings(courseId, { inheritFromOrg: true });
    } else {
      const data = get(formStore);
      await aiTutorApi.updateCourseSettings(courseId, { ...data, inheritFromOrg: false });
    }

    if (aiTutorApi.courseSettings) {
      captureSavedSnapshot();
    }
  }

  function handleDiscard() {
    if (!savedStateSnapshot) return;

    const parsed = JSON.parse(savedStateSnapshot) as {
      inheritFromOrg: boolean;
      settings: AiTutorSettings;
    };

    inheritFromOrg = parsed.inheritFromOrg;
    formStore.set(parsed.settings);
  }
</script>

<Page.Root class="mx-auto flex w-full px-3 sm:w-[90%] sm:px-4 md:max-w-2xl lg:max-w-3xl">
  <UnsavedChanges {hasUnsavedChanges} />
  <Page.Header>
    <Page.HeaderContent>
      <Page.Title>{$t('aiTutor.page.course.title')}</Page.Title>
      <Page.Subtitle>{$t('aiTutor.page.course.description')}</Page.Subtitle>
    </Page.HeaderContent>
  </Page.Header>

  <Page.Body>
    {#snippet child()}
      {#if !initialized}
        <p class="ui:text-muted-foreground text-sm">{$t('aiTutor.state.loading')}</p>
      {:else}
        <Field.Group>
          <AttentionHighlight id="inheritance">
            <Field.Set>
              <Field.Legend>{$t('aiTutor.section.inheritance')}</Field.Legend>
              <Field.Description>{$t('aiTutor.section.inheritance_description')}</Field.Description>

              <Field.Field orientation="horizontal">
                <Switch bind:checked={inheritFromOrg} />
                <Label>{$t('aiTutor.field.inheritFromOrg')}</Label>
              </Field.Field>
            </Field.Set>
          </AttentionHighlight>

          {#if !inheritFromOrg}
            <Field.Separator />
            <AttentionHighlight id="tutor-settings">
              <TutorSettingsForm store={formStore} disabled={aiTutorApi.saving} />
            </AttentionHighlight>
          {/if}

          {#if IS_DIG_DEEPER_ENABLED && IS_AI_ENABLED}
            <CourseDigDeeper {courseId} />
          {/if}
        </Field.Group>
      {/if}
    {/snippet}
  </Page.Body>

  <Page.SettingsActions
    hasChanges={hasUnsavedChanges}
    loading={aiTutorApi.saving}
    disabled={!initialized || aiTutorApi.saving}
    statusLabel={$t('common.unsaved_changes.label')}
    discardLabel={$t('common.discard')}
    saveLabel={$t('common.save_changes')}
    onSave={handleSave}
    onDiscard={handleDiscard}
  />
</Page.Root>
