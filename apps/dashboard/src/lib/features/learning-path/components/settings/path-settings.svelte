<script lang="ts">
  import { untrack } from 'svelte';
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
  import {
    buildPathSettingsPayload,
    getExternalPathSettingsChanges,
    isPathSettingsDirty,
    toPathSettingsFields
  } from '../../utils/path-settings-utils';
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
  import type {
    LearningPathDetail,
    PathSettingsDraft,
    PathSettingsFields,
    UpdateLearningPathInput
  } from '../../utils/types';

  interface Props {
    path: LearningPathDetail;
    hasUnsavedChanges?: boolean;
  }

  let { path, hasUnsavedChanges = $bindable(false) }: Props = $props();

  let form = $state(toPathSettingsDraft(path));
  let snapshot = $state(toPathSettingsDraft(path));

  let currentPathId = path.id;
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
    value: () => form.reminderDaysBefore,
    format: formatReminderDays,
    parse: parseReminderDays,
    normalize: parseReminderDays,
    onChange: (days) => {
      form.reminderDaysBefore = days;
    }
  });

  const reminderDaysError = $derived(
    parseReminderDays(reminderDaysField.draft) === undefined
      ? $t('learningPath.settings.reminders.days_before_invalid')
      : ''
  );

  $effect(() => {
    const pathId = path.id;
    const incoming = toPathSettingsFields(path);
    const incomingDraft = toPathSettingsDraft(path);

    untrack(() => syncWithPath(pathId, incoming, incomingDraft));
  });

  // eslint-disable-next-line svelte/prefer-writable-derived -- must stay writable: bound to parent via bind:hasUnsavedChanges
  $effect(() => {
    hasUnsavedChanges = isPathSettingsDirty(form, snapshot) || isPathSettingsDraftDirty(form, snapshot);
  });

  function syncWithPath(pathId: string, incoming: PathSettingsFields, incomingDraft: PathSettingsDraft) {
    if (pathId !== currentPathId) {
      currentPathId = pathId;
      Object.assign(form, incoming);
      Object.assign(form, incomingDraft);
      Object.assign(snapshot, incoming);
      Object.assign(snapshot, incomingDraft);
      errors = {};
      learningPathApi.resetErrors();
      hasUnsavedChanges = false;
      return;
    }

    const { fieldUpdates, savedUpdates } = getExternalPathSettingsChanges(form, snapshot, incoming);
    Object.assign(form, fieldUpdates);
    Object.assign(snapshot, savedUpdates);

    syncExternalDraftChanges(incomingDraft);
  }

  function syncExternalDraftChanges(incomingDraft: PathSettingsDraft) {
    const scalarKeys = [
      'coverImageAlt',
      'isPaused',
      'showAuthors',
      'showDuration',
      'durationMinutesOverride',
      'overdueReminderEveryDays',
      'overdueReminderLimit'
    ] as const;

    for (const key of scalarKeys) {
      if (incomingDraft[key] === snapshot[key]) continue;

      const fieldWasUnedited = form[key] === snapshot[key];
      Object.assign(snapshot, { [key]: incomingDraft[key] });

      if (fieldWasUnedited) {
        Object.assign(form, { [key]: incomingDraft[key] });
      }
    }

    const remindersChangedExternally =
      JSON.stringify(incomingDraft.reminderDaysBefore) !== JSON.stringify(snapshot.reminderDaysBefore);

    if (remindersChangedExternally) {
      const remindersWasUnedited =
        JSON.stringify(form.reminderDaysBefore) === JSON.stringify(snapshot.reminderDaysBefore);

      snapshot.reminderDaysBefore = [...incomingDraft.reminderDaysBefore];

      if (remindersWasUnedited) {
        form.reminderDaysBefore = [...incomingDraft.reminderDaysBefore];
      }
    }

    if (!haveSameTagIds(incomingDraft.tagIds, snapshot.tagIds)) {
      const tagsWasUnedited = haveSameTagIds(form.tagIds, snapshot.tagIds);

      snapshot.tagIds = [...incomingDraft.tagIds];

      if (tagsWasUnedited) {
        form.tagIds = [...incomingDraft.tagIds];
      }
    }
  }

  const pathLink = $derived(form.slug ? `${$currentOrgDomain}/learning-paths/${form.slug}` : '#');

  const PEOPLE_LINK_MARKER = '@@people@@';

  const peoplePageHref = $derived(path.publicId ? resolve(`/paths/${path.publicId}/people`, {}) : '#');

  const selfEnrollmentAccessParts = $derived.by(() => {
    const accessText = $t('learningPath.settings.self_enrollment.access', { people: PEOPLE_LINK_MARKER });
    const [before = '', after = ''] = accessText.split(PEOPLE_LINK_MARKER);

    return { before, after };
  });

  const pausedSinceLabel = $derived.by(() => {
    if (!snapshot.isPaused || !form.isPaused || !path.pausedAt) return '';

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

  function handlePrivateToggle(checked: boolean) {
    form.isPrivate = checked;
    if (checked) {
      form.selfEnrollment = false;
    }
    hasUnsavedChanges = true;
  }

  function handlePauseToggle(checked: boolean) {
    if (checked && !form.isPaused) {
      pauseDialogOpen = true;
      return;
    }

    form.isPaused = checked;
  }

  async function generateNewPathLink() {
    if (!path || isGeneratingLink) return;

    isGeneratingLink = true;
    try {
      const generatedSlug = generatePathSlug(form.name || path.name);
      const pathPublicId = path.publicId ?? path.id;
      const response = await learningPathApi.update(pathPublicId, { slug: generatedSlug }, { showSuccessToast: false });

      if (learningPathApi.success && response) {
        form.slug = response.slug ?? generatedSlug;
        snapshot.slug = form.slug;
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
    form.coverImage = '';
    hasUnsavedChanges = true;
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

    if (!form.name.trim()) {
      errors.name = $t('learningPath.settings.general.name_required');
      return;
    }

    if (!form.description.trim()) {
      errors.description = $t('learningPath.settings.general.description_required');
      return;
    }

    if (reminderDaysError) {
      snackbar.error('learningPath.settings.reminders.days_before_invalid');
      return;
    }

    if (form.isPublished && !form.slug) {
      form.slug = generatePathSlug(form.name.trim());
    }

    const pathPublicId = path.publicId ?? path.id;
    const submittedForm = $state.snapshot(form);
    const basePayload = buildPathSettingsPayload(submittedForm, snapshot);
    const draftPayload = toPathSettingsPayload(submittedForm);

    const payload: UpdateLearningPathInput = { ...basePayload };

    if (submittedForm.coverImageAlt !== snapshot.coverImageAlt) {
      payload.coverImageAlt = draftPayload.coverImageAlt;
    }

    if (submittedForm.isPaused !== snapshot.isPaused) {
      payload.isPaused = draftPayload.isPaused;
    }

    if (submittedForm.showAuthors !== snapshot.showAuthors) {
      payload.showAuthors = draftPayload.showAuthors;
    }

    if (submittedForm.showDuration !== snapshot.showDuration) {
      payload.showDuration = draftPayload.showDuration;
    }

    if (submittedForm.durationMinutesOverride !== snapshot.durationMinutesOverride) {
      payload.durationMinutesOverride = draftPayload.durationMinutesOverride;
    }

    if (JSON.stringify(submittedForm.reminderDaysBefore) !== JSON.stringify(snapshot.reminderDaysBefore)) {
      payload.reminderDaysBefore = draftPayload.reminderDaysBefore;
    }

    if (submittedForm.overdueReminderEveryDays !== snapshot.overdueReminderEveryDays) {
      payload.overdueReminderEveryDays = draftPayload.overdueReminderEveryDays;
    }

    if (submittedForm.overdueReminderLimit !== snapshot.overdueReminderLimit) {
      payload.overdueReminderLimit = draftPayload.overdueReminderLimit;
    }

    const updated = await learningPathApi.update(pathPublicId, payload, { showSuccessToast: false });

    if (!updated) {
      showSaveError();
      return;
    }

    const tagsChanged = !haveSameTagIds(submittedForm.tagIds, snapshot.tagIds);
    const tagsSaved = !tagsChanged || (await learningPathApi.setTags(pathPublicId, submittedForm.tagIds));

    const savedForm = toPathSettingsDraft(path);
    const savedBaseFields = toPathSettingsFields(updated);
    Object.assign(savedForm, savedBaseFields);
    savedForm.slug = updated.slug ?? submittedForm.slug;

    if (payload.coverImageAlt !== undefined) {
      savedForm.coverImageAlt = submittedForm.coverImageAlt;
    }

    if (payload.isPaused !== undefined) {
      savedForm.isPaused = submittedForm.isPaused;
    }

    if (payload.showAuthors !== undefined) {
      savedForm.showAuthors = submittedForm.showAuthors;
    }

    if (payload.showDuration !== undefined) {
      savedForm.showDuration = submittedForm.showDuration;
    }

    if (payload.durationMinutesOverride !== undefined) {
      savedForm.durationMinutesOverride = submittedForm.durationMinutesOverride;
    }

    if (payload.reminderDaysBefore !== undefined) {
      savedForm.reminderDaysBefore = [...submittedForm.reminderDaysBefore];
    }

    if (payload.overdueReminderEveryDays !== undefined) {
      savedForm.overdueReminderEveryDays = submittedForm.overdueReminderEveryDays;
    }

    if (payload.overdueReminderLimit !== undefined) {
      savedForm.overdueReminderLimit = submittedForm.overdueReminderLimit;
    }

    if (tagsSaved) {
      savedForm.tagIds = [...submittedForm.tagIds];
    }

    const formUnchangedDuringSave = JSON.stringify($state.snapshot(form)) === JSON.stringify(submittedForm);

    Object.assign(snapshot, savedForm);

    if (formUnchangedDuringSave) {
      Object.assign(form, savedForm);
    }

    if (!tagsSaved) {
      snackbar.error('learningPath.settings.topics.save_failed');
      return;
    }

    snackbar.success('learningPath.snackbar.settings_saved');
  }

  export function handleDiscard() {
    Object.assign(form, $state.snapshot(snapshot));
    errors = {};
    hasUnsavedChanges = false;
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

<PausePathDialog bind:open={pauseDialogOpen} onConfirm={() => (form.isPaused = true)} />

<PathShareDialog bind:open={shareDialogOpen} pathId={path.id} pathName={path.name} isPrivate={form.isPrivate} />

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
          <UploadWidget
            bind:imageURL={form.coverImage}
            onchange={() => {
              hasUnsavedChanges = true;
            }}
          />
        {/if}
      </Field.Field>
      <Field.Field>
        <div class="relative w-fit">
          <img
            alt={form.coverImageAlt || $t('learningPath.settings.cover_image.alt')}
            src={form.coverImage || DEFAULT_LEARNING_PATH_BANNER_IMAGE}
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
          bind:value={form.coverImageAlt}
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
          bind:value={form.name}
          errorMessage={errors.name}
          testId="path-settings-title"
          onInput={() => {
            hasUnsavedChanges = true;
          }}
        />
      </Field.Field>

      <Field.Field>
        <TextareaField
          label={$t('learningPath.settings.general.description_label')}
          placeholder={$t('learningPath.settings.general.description_placeholder')}
          className="w-full"
          isRequired
          bind:value={form.description}
          errorMessage={errors.description}
          onchange={() => {
            hasUnsavedChanges = true;
          }}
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
          {#if form.slug}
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

  <PathTagsField bind:tagIds={form.tagIds} />

  <Field.Separator />

  <Field.Set>
    <Field.Legend>{$t('learningPath.settings.welcome_email.legend')}</Field.Legend>
    <Field.Description>{$t('learningPath.settings.welcome_email.desc')}</Field.Description>
    <div class="w-full max-w-md">
      <TextEditor
        content={form.welcomeEmailMessage}
        placeholder={$t('learningPath.settings.welcome_email.placeholder')}
        class="w-full"
        editorClass="h-auto! max-h-[200px] min-h-[120px]"
        onChange={(text) => {
          form.welcomeEmailMessage = text;
          hasUnsavedChanges = true;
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
        value={form.sequentialUnlock ? 'sequential' : 'free'}
        onValueChange={(val) => {
          form.sequentialUnlock = val === 'sequential';
          hasUnsavedChanges = true;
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
      <Switch
        id="self-enrollment-switch"
        checked={form.selfEnrollment}
        disabled={form.isPrivate}
        onCheckedChange={(checked) => {
          form.selfEnrollment = checked;
          hasUnsavedChanges = true;
        }}
      />
      <Label for="self-enrollment-switch">
        {form.selfEnrollment
          ? $t('learningPath.settings.self_enrollment.enabled')
          : $t('learningPath.settings.self_enrollment.disabled')}
      </Label>
    </Field.Field>
    {#if form.isPrivate}
      <Field.Description>{$t('learningPath.settings.self_enrollment.private_blocked')}</Field.Description>
    {/if}
  </Field.Set>

  <Field.Separator />

  <Field.Set id="private">
    <Field.Field orientation="horizontal">
      <Field.Content>
        <Field.Label for="path-private-switch">{$t('learningPath.settings.private.label')}</Field.Label>
        <Field.Description>{$t('learningPath.settings.private.description')}</Field.Description>
      </Field.Content>
      <Switch
        id="path-private-switch"
        data-testid="path-settings-private"
        checked={form.isPrivate}
        onCheckedChange={handlePrivateToggle}
      />
    </Field.Field>
    <Field.Field>
      <Button variant="outline" size="sm" class="w-fit!" onclick={() => (shareDialogOpen = true)}>
        <Share2Icon size={14} />
        {$t('learningPath.settings.visibility.share_link')}
      </Button>
    </Field.Field>
  </Field.Set>

  <Field.Separator />

  <Field.Set id="access">
    <Field.Legend>{$t('learningPath.settings.access.legend')}</Field.Legend>
    <Field.Description>{$t('learningPath.settings.access.desc')}</Field.Description>
    <Field.Field orientation="horizontal">
      <Switch
        id="path-pause-switch"
        data-testid="path-settings-pause"
        bind:checked={() => form.isPaused, handlePauseToggle}
      />
      <Field.Content>
        <Label for="path-pause-switch">{$t('learningPath.settings.access.pause_label')}</Label>
        {#if pausedSinceLabel}
          <Field.Description>{pausedSinceLabel}</Field.Description>
        {:else if form.isPaused && !snapshot.isPaused}
          <Field.Description>{$t('learningPath.settings.access.pause_pending')}</Field.Description>
        {:else if !form.isPaused && snapshot.isPaused}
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
        <Switch id="path-show-authors-switch" bind:checked={form.showAuthors} />
        <Field.Content>
          <Label for="path-show-authors-switch">{$t('learningPath.settings.display.show_authors')}</Label>
          <Field.Description>{$t('learningPath.settings.display.show_authors_help')}</Field.Description>
        </Field.Content>
      </Field.Field>

      <Field.Field orientation="horizontal">
        <Switch id="path-show-duration-switch" bind:checked={form.showDuration} />
        <Field.Content>
          <Label for="path-show-duration-switch">{$t('learningPath.settings.display.show_duration')}</Label>
          <Field.Description>{$t('learningPath.settings.display.show_duration_help')}</Field.Description>
        </Field.Content>
      </Field.Field>

      {#if form.showDuration}
        <NumberField
          label={$t('learningPath.settings.display.override_label')}
          placeholder={path.computedDurationMinutes ? String(path.computedDurationMinutes) : ''}
          helperMessage={durationOverrideHelper}
          className="w-full"
          integer
          allowEmpty
          min={1}
          max={100000}
          bind:value={form.durationMinutesOverride}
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
        value={form.overdueReminderEveryDays}
        onValueChange={(next) => {
          if (next !== null) form.overdueReminderEveryDays = next;
        }}
      />

      <NumberField
        label={$t('learningPath.settings.reminders.overdue_limit_label')}
        helperMessage={$t('learningPath.settings.reminders.overdue_limit_helper')}
        className="w-full"
        integer
        min={0}
        max={52}
        value={form.overdueReminderLimit}
        onValueChange={(next) => {
          if (next !== null) form.overdueReminderLimit = next;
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
        <Switch
          id="publish-path-switch"
          data-testid="path-settings-publish"
          checked={form.isPublished}
          onCheckedChange={(checked) => {
            form.isPublished = checked;
            hasUnsavedChanges = true;
          }}
        />
        <Label for="publish-path-switch">
          {form.isPublished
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
