<script lang="ts">
  import { untrack } from 'svelte';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { Button } from '@cio/ui/base/button';
  import * as Field from '@cio/ui/base/field';
  import { Switch } from '@cio/ui/base/switch';
  import { Label } from '@cio/ui/base/label';
  import * as RadioGroup from '@cio/ui/base/radio-group';
  import RotateCcwIcon from '@lucide/svelte/icons/rotate-ccw';
  import ArrowUpRightIcon from '@lucide/svelte/icons/arrow-up-right';
  import Copy from '@lucide/svelte/icons/copy';
  import { InputField } from '@cio/ui/custom/input-field';
  import { TextareaField } from '@cio/ui/custom/textarea-field';
  import { IconButton } from '@cio/ui/custom/icon-button';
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
  import {
    getSelfEnrollmentState,
    hasPrivateCourseInPath,
    resolvePathSettingsErrorMessage
  } from '../../utils/path-settings';
  import type { LearningPathDetail, PathSettingsFields } from '../../utils/types';

  interface Props {
    path: LearningPathDetail;
    hasUnsavedChanges?: boolean;
  }

  let { path, hasUnsavedChanges = $bindable(false) }: Props = $props();

  let form = $state(toPathSettingsFields(path));
  let snapshot = $state(toPathSettingsFields(path));

  let currentPathId = path.id;
  let isGeneratingLink = $state(false);
  let isDeleting = $state(false);
  let deleteModalOpen = $state(false);

  let errors = $state<{
    name?: string;
    description?: string;
  }>({});

  $effect(() => {
    const pathId = path.id;
    const incoming = toPathSettingsFields(path);

    untrack(() => syncWithPath(pathId, incoming));
  });

  // eslint-disable-next-line svelte/prefer-writable-derived -- must stay writable: bound to parent via bind:hasUnsavedChanges
  $effect(() => {
    hasUnsavedChanges = isPathSettingsDirty(form, snapshot);
  });

  function syncWithPath(pathId: string, incoming: PathSettingsFields) {
    if (pathId !== currentPathId) {
      currentPathId = pathId;
      Object.assign(form, incoming);
      Object.assign(snapshot, incoming);
      errors = {};
      learningPathApi.resetErrors();
      hasUnsavedChanges = false;
      return;
    }

    const { fieldUpdates, savedUpdates } = getExternalPathSettingsChanges(form, snapshot, incoming);
    Object.assign(form, fieldUpdates);
    Object.assign(snapshot, savedUpdates);
  }

  const pathLink = $derived(form.slug ? `${$currentOrgDomain}/learning-paths/${form.slug}` : '#');

  const PEOPLE_LINK_MARKER = '@@people@@';

  const peoplePageHref = $derived(path.publicId ? resolve(`/paths/${path.publicId}/people`, {}) : '#');

  const selfEnrollmentAccessParts = $derived.by(() => {
    const accessText = $t('learningPath.settings.self_enrollment.access', { people: PEOPLE_LINK_MARKER });
    const [before = '', after = ''] = accessText.split(PEOPLE_LINK_MARKER);

    return { before, after };
  });

  const hasPrivateCourse = $derived(hasPrivateCourseInPath(path.courses));
  const selfEnrollmentState = $derived(
    getSelfEnrollmentState({
      isPrivate: form.isPrivate,
      hasPrivateCourse,
      selfEnrollment: form.selfEnrollment
    })
  );

  function handlePrivateToggle(checked: boolean) {
    form.isPrivate = checked;
    if (checked) {
      form.selfEnrollment = false;
    }
    learningPathApi.clearError('selfEnrollment');
    hasUnsavedChanges = true;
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
      } else {
        snackbar.error(resolvePathSettingsErrorMessage(learningPathApi.errors, learningPathApi.error));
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

    if (form.isPublished && !form.slug) {
      form.slug = generatePathSlug(form.name.trim());
    }

    const pathPublicId = path.publicId ?? path.id;
    const payload = buildPathSettingsPayload(form, snapshot);
    const updated = await learningPathApi.update(pathPublicId, payload, { showSuccessToast: false });
    if (!updated) {
      snackbar.error(resolvePathSettingsErrorMessage(learningPathApi.errors, learningPathApi.error));

      return;
    }

    snackbar.success('learningPath.snackbar.settings_saved');

    const savedFields = toPathSettingsFields(updated);
    Object.assign(form, savedFields);
    Object.assign(snapshot, savedFields);
    hasUnsavedChanges = false;
  }

  export function handleDiscard() {
    Object.assign(form, snapshot);
    errors = {};
    learningPathApi.resetErrors();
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
            alt={$t('learningPath.settings.cover_image.alt')}
            src={form.coverImage || DEFAULT_LEARNING_PATH_BANNER_IMAGE}
            class="relative mt-2 h-[200px] w-[280px] rounded-md border object-cover md:mt-0"
          />
        </div>
      </Field.Field>
    </Field.Group>
  </Field.Set>

  <Field.Separator />

  <Field.Set id="share">
    <Field.Legend>{$t('learningPath.settings.general.legend')}</Field.Legend>
    <Field.Group>
      <Field.Field>
        <InputField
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
        disabled={selfEnrollmentState.disabled}
        onCheckedChange={(checked) => {
          form.selfEnrollment = checked;
          learningPathApi.clearError('selfEnrollment');
          hasUnsavedChanges = true;
        }}
      />
      <Label for="self-enrollment-switch">
        {form.selfEnrollment
          ? $t('learningPath.settings.self_enrollment.enabled')
          : $t('learningPath.settings.self_enrollment.disabled')}
      </Label>
    </Field.Field>
    {#if selfEnrollmentState.blockedReasonKey}
      <Field.Description>{$t(selfEnrollmentState.blockedReasonKey)}</Field.Description>
    {/if}
    {#if learningPathApi.errors.selfEnrollment}
      <Field.Error>{$t(learningPathApi.errors.selfEnrollment)}</Field.Error>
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
