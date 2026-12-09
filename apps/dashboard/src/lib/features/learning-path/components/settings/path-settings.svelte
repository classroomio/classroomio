<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { Button } from '@cio/ui/base/button';
  import * as Field from '@cio/ui/base/field';
  import { Input } from '@cio/ui/base/input';
  import { Switch } from '@cio/ui/base/switch';
  import { Label } from '@cio/ui/base/label';
  import * as RadioGroup from '@cio/ui/base/radio-group';
  import RotateCcwIcon from '@lucide/svelte/icons/rotate-ccw';
  import ArrowUpRightIcon from '@lucide/svelte/icons/arrow-up-right';
  import Copy from '@lucide/svelte/icons/copy';
  import Share2Icon from '@lucide/svelte/icons/share-2';
  import { InputField } from '@cio/ui/custom/input-field';
  import { TextareaField } from '@cio/ui/custom/textarea-field';
  import { NumberField } from '@cio/ui/custom/number-field';
  import { IconButton } from '@cio/ui/custom/icon-button';
  import { FieldDraft } from '@cio/ui/hooks/field-draft.svelte';
  import { DeleteModal, AttentionHighlight, UploadWidget, TextEditor } from '$features/ui';
  import { DEFAULT_LEARNING_PATH_BANNER_IMAGE } from '@cio/ui';
  import { handleOpenWidget } from '$features/ui/course-landing-page/store';
  import { copyToClipboard } from '$lib/utils/functions/formatYoutubeVideo';
  import { ROUTE_NAME, ROUTE_SECTIONS } from '$lib/routing/routes';
  import { snackbar } from '$features/ui/snackbar/store';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrgDomain, currentOrgPath, isOrgAdmin } from '$lib/utils/store/org';
  import { learningPathApi } from '../../api';
  import { generatePathSlug } from '@cio/utils/functions';
  import { PathShareDialog } from '../share';
  import PausePathDialog from './pause-path-dialog.svelte';
  import PathTagsField from './path-tags-field.svelte';
  import {
    formatReminderDays,
    haveSameTagIds,
    isPathSettingsDraftDirty,
    parseReminderDays,
    splitMinutes,
    toPathSettingsDraft,
    toPathSettingsPayload
  } from './path-settings-utils';
  import type { LearningPathDetail } from '../../utils/types';

  interface Props {
    path: LearningPathDetail;
    hasUnsavedChanges?: boolean;
  }

  let { path, hasUnsavedChanges = $bindable(false) }: Props = $props();

  const draft = $state(toPathSettingsDraft(path));
  let snapshot = $state(toPathSettingsDraft(path));

  let currentPathId = $state(path.id);
  let isGeneratingLink = $state(false);
  let isDeleting = $state(false);
  let deleteModalOpen = $state(false);
  let pauseDialogOpen = $state(false);
  let shareDialogOpen = $state(false);

  let errors = $state<{
    name?: string;
    description?: string;
  }>({});

  const reminderDaysField = new FieldDraft<number[]>({
    value: () => draft.reminderDaysBefore,
    format: formatReminderDays,
    parse: parseReminderDays,
    normalize: parseReminderDays,
    onChange: (days) => {
      draft.reminderDaysBefore = days;
    }
  });

  const reminderDaysError = $derived(
    parseReminderDays(reminderDaysField.draft) === undefined
      ? $t('learningPath.settings.reminders.days_before_invalid')
      : ''
  );

  $effect(() => {
    if (path.id !== currentPathId) {
      currentPathId = path.id;
      Object.assign(draft, toPathSettingsDraft(path));
      snapshot = toPathSettingsDraft(path);
      errors = {};
      learningPathApi.resetErrors();
      hasUnsavedChanges = false;
    }
  });

  // eslint-disable-next-line svelte/prefer-writable-derived -- must stay writable: bound to parent via bind:hasUnsavedChanges
  $effect(() => {
    hasUnsavedChanges = isPathSettingsDraftDirty(draft, snapshot);
  });

  const pathLink = $derived(draft.slug ? `${$currentOrgDomain}/learning-paths/${draft.slug}` : '#');

  const PEOPLE_LINK_MARKER = '@@people@@';

  const peoplePageHref = $derived(path.publicId ? resolve(`/paths/${path.publicId}/people`, {}) : '#');

  const selfEnrollmentAccessParts = $derived.by(() => {
    const accessText = $t('learningPath.settings.self_enrollment.access', { people: PEOPLE_LINK_MARKER });
    const [before = '', after = ''] = accessText.split(PEOPLE_LINK_MARKER);

    return { before, after };
  });

  const pausedSinceLabel = $derived.by(() => {
    if (!snapshot.isPaused || !draft.isPaused || !path.pausedAt) return '';

    const pausedOn = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(path.pausedAt));

    return $t('learningPath.settings.access.paused_since', { date: pausedOn });
  });

  function formatMinutes(totalMinutes: number) {
    const { hours, minutes } = splitMinutes(totalMinutes);
    if (!hours) return $t('learningPath.settings.display.minutes', { minutes });
    if (!minutes) return $t('learningPath.settings.display.hours', { hours });

    return $t('learningPath.settings.display.hours_minutes', { hours, minutes });
  }

  const durationOverrideHelper = $derived(
    path.computedDurationMinutes
      ? $t('learningPath.settings.display.override_helper', {
          duration: formatMinutes(path.computedDurationMinutes)
        })
      : $t('learningPath.settings.display.override_helper_none')
  );

  function handlePauseToggle(checked: boolean) {
    if (checked && !draft.isPaused) {
      pauseDialogOpen = true;
      return;
    }

    draft.isPaused = checked;
  }

  async function generateNewPathLink() {
    if (!path || isGeneratingLink) return;

    isGeneratingLink = true;
    try {
      const generatedSlug = generatePathSlug(draft.name || path.name);
      const pathPublicId = path.publicId ?? path.id;
      const response = await learningPathApi.update(pathPublicId, { slug: generatedSlug }, { showSuccessToast: false });

      if (learningPathApi.success && response) {
        draft.slug = response.slug ?? generatedSlug;
        snapshot.slug = draft.slug;
        snackbar.success('learningPath.snackbar.link_generated');
      } else if (learningPathApi.errors.slug) {
        snackbar.error(learningPathApi.errors.slug);
      }
    } catch (error) {
      console.error(error);
      snackbar.error();
    } finally {
      isGeneratingLink = false;
    }
  }

  function handleOpenUploadWidget() {
    $handleOpenWidget.open = true;
  }

  function handleResetCover() {
    draft.coverImage = '';
  }

  function showSaveError() {
    if (learningPathApi.errors.slug) {
      snackbar.error(learningPathApi.errors.slug);
      return;
    }

    if (learningPathApi.lastError?.field === 'selfEnrollment') {
      snackbar.error('learningPath.settings.self_enrollment.private_courses_error');
      return;
    }

    snackbar.error('learningPath.settings.save_failed');
  }

  export async function handleSave() {
    errors = {};

    if (!draft.name.trim()) {
      errors.name = $t('learningPath.settings.general.name_required');
      return;
    }

    if (!draft.description.trim()) {
      errors.description = $t('learningPath.settings.general.description_required');
      return;
    }

    if (reminderDaysError) {
      snackbar.error('learningPath.settings.reminders.days_before_invalid');
      return;
    }

    const pathPublicId = path.publicId ?? path.id;

    if (draft.isPublished && !draft.slug) {
      draft.slug = generatePathSlug(draft.name.trim());
    }

    const submittedDraft = $state.snapshot(draft);
    const updated = await learningPathApi.update(pathPublicId, toPathSettingsPayload(submittedDraft), {
      showSuccessToast: false
    });

    if (!updated) {
      showSaveError();
      return;
    }

    const tagsChanged = !haveSameTagIds(submittedDraft.tagIds, snapshot.tagIds);
    const tagsSaved = !tagsChanged || (await learningPathApi.setTags(pathPublicId, submittedDraft.tagIds));

    const savedState = toPathSettingsDraft(path);
    savedState.slug = updated.slug ?? submittedDraft.slug;

    if (JSON.stringify($state.snapshot(draft)) === JSON.stringify(submittedDraft)) {
      Object.assign(draft, { ...savedState, tagIds: submittedDraft.tagIds });
    }

    snapshot = savedState;

    if (!tagsSaved) {
      snackbar.error('learningPath.settings.topics.save_failed');
      return;
    }

    snackbar.success('learningPath.snackbar.settings_saved');
  }

  export function handleDiscard() {
    Object.assign(draft, $state.snapshot(snapshot));
    errors = {};
  }

  async function handleDeletePath() {
    isDeleting = true;

    try {
      await learningPathApi.delete(path.publicId ?? path.id);
      if (learningPathApi.success) {
        goto(resolve(`${$currentOrgPath}/paths`, {}));
      }
    } catch (err) {
      console.error('Failed to delete learning path:', err);
      snackbar.error();
    } finally {
      deleteModalOpen = false;
      isDeleting = false;
    }
  }
</script>

<DeleteModal
  bind:open={deleteModalOpen}
  onDelete={handleDeletePath}
  isLoading={isDeleting}
  title={$t('learningPath.settings.danger.delete_title')}
  description={$t('learningPath.settings.danger.delete_description', { name: path.name })}
/>

<PausePathDialog bind:open={pauseDialogOpen} onConfirm={() => (draft.isPaused = true)} />

<PathShareDialog bind:open={shareDialogOpen} pathId={path.id} pathName={path.name} isPrivate={draft.isPrivate} />

<Field.Group class="w-full max-w-md! px-2">
  <Field.Set>
    <Field.Legend>{$t('learningPath.settings.cover_image.legend')}</Field.Legend>
    <Field.Description>{$t('learningPath.settings.cover_image.desc')}</Field.Description>
    <Field.Group>
      <Field.Field>
        <div class="flex items-center gap-2">
          <Button variant="secondary" onclick={handleOpenUploadWidget}>
            {$t('learningPath.settings.cover_image.replace')}
          </Button>
          <Button variant="outline" onclick={handleResetCover}>
            {$t('learningPath.settings.cover_image.reset')}
          </Button>
        </div>
        {#if $handleOpenWidget.open}
          <UploadWidget bind:imageURL={draft.coverImage} />
        {/if}
      </Field.Field>
      <Field.Field>
        <div class="relative w-fit">
          <img
            alt={draft.coverImageAlt}
            src={draft.coverImage || DEFAULT_LEARNING_PATH_BANNER_IMAGE}
            class="relative mt-2 h-[200px] w-[280px] rounded-md border object-cover md:mt-0"
          />
        </div>
      </Field.Field>
      <Field.Field>
        <InputField
          name="path-cover-image-alt"
          label={$t('learningPath.settings.cover_image.alt_label')}
          placeholder={$t('learningPath.settings.cover_image.alt_placeholder')}
          helperMessage={$t('learningPath.settings.cover_image.alt_helper')}
          className="w-full"
          maxLength={300}
          bind:value={draft.coverImageAlt}
          testId="path-settings-cover-alt"
        />
      </Field.Field>
    </Field.Group>
  </Field.Set>

  <Field.Separator />

  <Field.Set id="share">
    <Field.Legend>{$t('learningPath.settings.general.legend')}</Field.Legend>
    <Field.Group>
      <Field.Field>
        <InputField
          name="path-title"
          label={$t('learningPath.settings.general.name_label')}
          placeholder={$t('learningPath.settings.general.name_placeholder')}
          className="w-full"
          isRequired
          bind:value={draft.name}
          errorMessage={errors.name}
          testId="path-settings-title"
        />
      </Field.Field>

      <Field.Field>
        <TextareaField
          label={$t('learningPath.settings.general.description_label')}
          placeholder={$t('learningPath.settings.general.description_placeholder')}
          className="w-full"
          isRequired
          bind:value={draft.description}
          errorMessage={errors.description}
        />
      </Field.Field>

      <Field.Field>
        <Field.Label class="justify-between">
          {$t('learningPath.settings.general.link')}

          <div class="flex items-center gap-1">
            <IconButton
              onclick={generateNewPathLink}
              loading={isGeneratingLink}
              tooltip={$t('learningPath.settings.general.generate_link')}
            >
              <RotateCcwIcon size={16} />
            </IconButton>
            <IconButton
              href={pathLink}
              target="_blank"
              disabled={isGeneratingLink || !path.slug}
              tooltip={$t('learningPath.settings.general.open_link')}
            >
              <ArrowUpRightIcon size={16} />
            </IconButton>
          </div>
        </Field.Label>

        <div class="flex items-center justify-between rounded-md border p-1">
          {#if draft.slug}
            <p class="text-sm">{pathLink}</p>
            <IconButton
              onclick={() => {
                copyToClipboard(pathLink);
              }}
              disabled={isGeneratingLink}
              tooltip={$t('learningPath.settings.general.copy_link')}
            >
              <Copy size={16} />
            </IconButton>
          {:else}
            <p class="text-sm">{$t('learningPath.settings.general.setup_landing_for_link')}</p>
          {/if}
        </div>
        {#if learningPathApi.errors.slug}
          <Field.Error>{$t(learningPathApi.errors.slug)}</Field.Error>
        {/if}
      </Field.Field>
    </Field.Group>
  </Field.Set>

  <Field.Separator />

  <PathTagsField bind:tagIds={draft.tagIds} />

  <Field.Separator />

  <Field.Set>
    <Field.Legend>{$t('learningPath.settings.welcome_email.legend')}</Field.Legend>
    <Field.Description>{$t('learningPath.settings.welcome_email.desc')}</Field.Description>
    <div class="w-full max-w-md">
      <TextEditor
        content={draft.welcomeEmailMessage}
        placeholder={$t('learningPath.settings.welcome_email.placeholder')}
        class="w-full"
        editorClass="h-auto! max-h-[200px] min-h-[120px]"
        onChange={(text) => {
          draft.welcomeEmailMessage = text;
        }}
      />
    </div>
  </Field.Set>

  <Field.Separator />

  <Field.Set>
    <Field.Legend>{$t('learningPath.settings.progression.legend')}</Field.Legend>
    <Field.Description>{$t('learningPath.settings.progression.desc')}</Field.Description>
    <Field.Field>
      <RadioGroup.Root
        value={draft.sequentialUnlock ? 'sequential' : 'free'}
        onValueChange={(val) => {
          draft.sequentialUnlock = val === 'sequential';
        }}
      >
        <div class="flex flex-col gap-3">
          <div class="flex items-center gap-2">
            <RadioGroup.Item value="free" id="progression-free" />
            <Label for="progression-free">{$t('learningPath.settings.progression.free')}</Label>
          </div>
          <div class="flex items-center gap-2">
            <RadioGroup.Item value="sequential" id="progression-sequential" />
            <Label for="progression-sequential">{$t('learningPath.settings.progression.sequential')}</Label>
          </div>
        </div>
      </RadioGroup.Root>
    </Field.Field>
  </Field.Set>

  <Field.Separator />

  <Field.Set>
    <Field.Legend>{$t('learningPath.settings.self_enrollment.legend')}</Field.Legend>
    <Field.Description>
      {selfEnrollmentAccessParts.before}<a
        href={peoplePageHref}
        data-testid="path-settings-people-link"
        class="ui:text-primary">{$t('learningPath.settings.self_enrollment.access_people')}</a
      >{selfEnrollmentAccessParts.after}
    </Field.Description>
    <Field.Field orientation="horizontal">
      <Switch id="self-enrollment-switch" bind:checked={draft.selfEnrollment} />
      <Label for="self-enrollment-switch">
        {draft.selfEnrollment
          ? $t('learningPath.settings.self_enrollment.enabled')
          : $t('learningPath.settings.self_enrollment.disabled')}
      </Label>
    </Field.Field>
    {#if draft.isPrivate}
      <Field.Description>{$t('learningPath.settings.self_enrollment.private_note')}</Field.Description>
    {/if}
  </Field.Set>

  <Field.Separator />

  <Field.Set id="visibility">
    <Field.Legend>{$t('learningPath.settings.visibility.legend')}</Field.Legend>
    <Field.Description>{$t('learningPath.settings.visibility.desc')}</Field.Description>
    <Field.Group>
      <Field.Field orientation="horizontal">
        <Switch id="path-private-switch" data-testid="path-settings-private" bind:checked={draft.isPrivate} />
        <Field.Content>
          <Label for="path-private-switch">{$t('learningPath.settings.visibility.private_label')}</Label>
          <Field.Description>{$t('learningPath.settings.visibility.private_help')}</Field.Description>
        </Field.Content>
      </Field.Field>
      <Field.Field>
        <Button variant="outline" size="sm" class="w-fit!" onclick={() => (shareDialogOpen = true)}>
          <Share2Icon size={14} />
          {$t('learningPath.settings.visibility.share_link')}
        </Button>
      </Field.Field>
    </Field.Group>
  </Field.Set>

  <Field.Separator />

  <Field.Set id="access">
    <Field.Legend>{$t('learningPath.settings.access.legend')}</Field.Legend>
    <Field.Description>{$t('learningPath.settings.access.desc')}</Field.Description>
    <Field.Field orientation="horizontal">
      <Switch
        id="path-pause-switch"
        data-testid="path-settings-pause"
        bind:checked={() => draft.isPaused, handlePauseToggle}
      />
      <Field.Content>
        <Label for="path-pause-switch">{$t('learningPath.settings.access.pause_label')}</Label>
        {#if pausedSinceLabel}
          <Field.Description>{pausedSinceLabel}</Field.Description>
        {:else if draft.isPaused && !snapshot.isPaused}
          <Field.Description>{$t('learningPath.settings.access.pause_pending')}</Field.Description>
        {:else if !draft.isPaused && snapshot.isPaused}
          <Field.Description>{$t('learningPath.settings.access.resume_pending')}</Field.Description>
        {/if}
      </Field.Content>
    </Field.Field>
  </Field.Set>

  <Field.Separator />

  <Field.Set id="learner-display">
    <Field.Legend>{$t('learningPath.settings.display.legend')}</Field.Legend>
    <Field.Description>{$t('learningPath.settings.display.desc')}</Field.Description>
    <Field.Group>
      <Field.Field orientation="horizontal">
        <Switch id="path-show-authors-switch" bind:checked={draft.showAuthors} />
        <Field.Content>
          <Label for="path-show-authors-switch">{$t('learningPath.settings.display.show_authors')}</Label>
          <Field.Description>{$t('learningPath.settings.display.show_authors_help')}</Field.Description>
        </Field.Content>
      </Field.Field>

      <Field.Field orientation="horizontal">
        <Switch id="path-show-duration-switch" bind:checked={draft.showDuration} />
        <Field.Content>
          <Label for="path-show-duration-switch">{$t('learningPath.settings.display.show_duration')}</Label>
          <Field.Description>{$t('learningPath.settings.display.show_duration_help')}</Field.Description>
        </Field.Content>
      </Field.Field>

      {#if draft.showDuration}
        <NumberField
          label={$t('learningPath.settings.display.override_label')}
          placeholder={path.computedDurationMinutes ? String(path.computedDurationMinutes) : ''}
          helperMessage={durationOverrideHelper}
          className="w-full"
          integer
          allowEmpty
          min={1}
          max={100000}
          bind:value={draft.durationMinutesOverride}
          testId="path-settings-duration-override"
        />
      {/if}
    </Field.Group>
  </Field.Set>

  <Field.Separator />

  <Field.Set id="reminders">
    <Field.Legend>{$t('learningPath.settings.reminders.legend')}</Field.Legend>
    <Field.Description>{$t('learningPath.settings.reminders.desc')}</Field.Description>
    <Field.Group>
      <Field.Field>
        <Field.Label for="path-reminder-days-before"
          >{$t('learningPath.settings.reminders.days_before_label')}</Field.Label
        >
        <Input
          id="path-reminder-days-before"
          value={reminderDaysField.draft}
          oninput={(event) => reminderDaysField.input(event.currentTarget.value)}
          onchange={() => reminderDaysField.commit()}
          placeholder="7, 1"
          aria-invalid={reminderDaysError ? 'true' : undefined}
          data-testid="path-settings-reminder-days"
        />
        {#if reminderDaysError}
          <Field.Error>{reminderDaysError}</Field.Error>
        {:else}
          <Field.Description>{$t('learningPath.settings.reminders.days_before_helper')}</Field.Description>
        {/if}
      </Field.Field>

      <NumberField
        label={$t('learningPath.settings.reminders.overdue_every_label')}
        helperMessage={$t('learningPath.settings.reminders.overdue_every_helper')}
        className="w-full"
        integer
        min={1}
        max={90}
        value={draft.overdueReminderEveryDays}
        onValueChange={(next) => {
          if (next !== null) draft.overdueReminderEveryDays = next;
        }}
      />

      <NumberField
        label={$t('learningPath.settings.reminders.overdue_limit_label')}
        helperMessage={$t('learningPath.settings.reminders.overdue_limit_helper')}
        className="w-full"
        integer
        min={0}
        max={52}
        value={draft.overdueReminderLimit}
        onValueChange={(next) => {
          if (next !== null) draft.overdueReminderLimit = next;
        }}
      />
    </Field.Group>
  </Field.Set>

  <Field.Separator />

  <Field.Set id="publish">
    <Field.Legend>{$t('learningPath.settings.publishing.legend')}</Field.Legend>
    <Field.Description>{$t('learningPath.settings.publishing.desc')}</Field.Description>
    <AttentionHighlight id={ROUTE_SECTIONS[ROUTE_NAME.LEARNING_PATH_SETTINGS].PUBLISH}>
      <Field.Field orientation="horizontal">
        <Switch id="publish-path-switch" data-testid="path-settings-publish" bind:checked={draft.isPublished} />
        <Label for="publish-path-switch">
          {draft.isPublished
            ? $t('learningPath.settings.publishing.published')
            : $t('learningPath.settings.publishing.unpublished')}
        </Label>
      </Field.Field>
    </AttentionHighlight>
  </Field.Set>

  {#if $isOrgAdmin}
    <Field.Separator />

    <Field.Set id="delete">
      <Field.Legend>{$t('learningPath.settings.danger.legend')}</Field.Legend>
      <Field.Description>{$t('learningPath.settings.danger.desc')}</Field.Description>
      <Field.Field>
        <Button
          variant="destructive"
          onclick={() => (deleteModalOpen = true)}
          loading={isDeleting}
          disabled={isDeleting}
          class="w-fit!"
          testId="path-settings-delete"
        >
          {$t('learningPath.settings.danger.delete_button')}
        </Button>
      </Field.Field>
    </Field.Set>
  {/if}
</Field.Group>
