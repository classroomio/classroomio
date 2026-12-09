<script lang="ts">
  import { untrack } from 'svelte';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { Badge } from '@cio/ui/base/badge';
  import { Label } from '@cio/ui/base/label';
  import { Switch } from '@cio/ui/base/switch';
  import * as RadioGroup from '@cio/ui/base/radio-group';
  import * as Select from '@cio/ui/base/select';
  import RotateCcwIcon from '@lucide/svelte/icons/rotate-ccw';
  import ArrowUpRightIcon from '@lucide/svelte/icons/arrow-up-right';
  import XIcon from '@lucide/svelte/icons/x';

  import CertificateDeadlineRequiredDialog from '$features/course/components/certificate-deadline-required-dialog.svelte';
  import { CourseTagPicker, PublicConversionSettingsCard } from '$features/course/components';
  import TemplateSettingsSection from '$features/course/components/template-settings-section.svelte';
  import ReminderPicker from '$features/course/components/live-session-reminders/reminder-picker.svelte';
  import DeliveryLogSheet from '$features/course/components/live-session-reminders/delivery-log-sheet.svelte';
  import {
    createReminderRow,
    getReminderRowErrors,
    reminderRowsToOffsets
  } from '$features/course/utils/live-session-reminder-utils';
  import { resolveLiveSessionReminderOffsets } from '@cio/utils/constants/live-session-reminder';
  import { publicConversionFlow } from '$features/course/store/public-conversion.svelte';
  import { BackButton } from '@cio/ui/custom/back-button';
  import { IconButton } from '@cio/ui/custom/icon-button';
  import { TextareaField } from '@cio/ui/custom/textarea-field';
  import { InputField } from '@cio/ui/custom/input-field';
  import { NumberField } from '@cio/ui/custom/number-field';
  import { Input } from '@cio/ui/base/input';
  import * as Field from '@cio/ui/base/field';
  import {
    UpgradeBanner,
    UnsavedChanges,
    UploadWidget,
    TextEditor,
    AttentionHighlight,
    SettingsCard,
    SettingsSeparator
  } from '$features/ui';
  import { Button } from '@cio/ui/base/button';
  import * as Dialog from '@cio/ui/base/dialog';

  import { settings } from '$features/course/utils/settings-store';
  import { getNavItemRoute } from '$features/course/utils/functions';
  import Copy from '@lucide/svelte/icons/copy';
  import * as Alert from '@cio/ui/base/alert';
  import LockOpenIcon from '@lucide/svelte/icons/lock-open';
  import type { TCourseType } from '@cio/db/types';
  import type { Course } from '../utils/types';
  import { t } from '$lib/utils/functions/translations';
  import { isObject } from '$lib/utils/functions/isObject';
  import { snackbar } from '$features/ui/snackbar/store';
  import { generateSlug, isPublishedComplianceMissingDeadline, isSelfEnrollmentAllowed } from '@cio/utils/functions';
  import { DEFAULT_COMPLIANCE_SETTINGS } from '../utils/compliance-utils';
  import { DeleteModal } from '$features/ui';
  import { contentApi, courseApi } from '$features/course/api';
  import { collectLockedContentItems } from '$features/course/utils/content-lock-utils';
  import { isSingleActivityCourse } from '$features/course/utils/course-format';
  import { tagApi } from '$features/tag/api';
  import { uploadImage } from '$lib/utils/services/upload';
  import { copyToClipboard } from '$lib/utils/functions/formatYoutubeVideo';
  import { handleOpenWidget } from '$features/ui/course-landing-page/store';
  import { currentOrgDomain, currentOrgPath, canUseCertificates, canDownloadCourseContent } from '$lib/utils/store/org';
  import { page } from '$app/stores';
  import { NAVIGATION_SOURCE, NAVIGATION_SOURCE_PARAM, ROUTE_NAME, ROUTE_SECTIONS } from '$lib/routing/routes';
  import { buildRoutePath } from '$lib/routing/route-path';

  interface Props {
    hasUnsavedChanges?: boolean;
  }

  let { hasUnsavedChanges = $bindable(false) }: Props = $props();

  let isLoading = $state(false);
  let isGeneratingLink = $state(false);
  let isDeleting = $state(false);
  let openCertificateDeadlineDialog = $state(false);
  let completionDeadlineTrigger = $state(0);
  let errors: {
    title: string | undefined;
    description: string | undefined;
  } = $state({
    title: undefined,
    description: undefined
  });
  let avatar: string | undefined;
  let openDeleteModal = $state(false);
  let selectedTagIds = $state<string[]>([]);
  let initialTagIds = $state<string[]>([]);
  let loadedCourseTagsForId = $state<string | null>(null);
  let initializedCourseId = $state<string | null>(null);
  let isTagPopoverOpen = $state(false);

  function normalizeTagIds(tagIds: string[]) {
    return Array.from(new Set(tagIds));
  }

  function areSameTagIds(a: string[], b: string[]) {
    if (a.length !== b.length) {
      return false;
    }

    const left = [...a].sort();
    const right = [...b].sort();

    return left.every((value, index) => value === right[index]);
  }

  async function loadCourseTags(courseId: string) {
    loadedCourseTagsForId = courseId;

    await Promise.all([tagApi.getTagGroups(), tagApi.getCourseTags(courseId)]);

    const assignedTagIds = normalizeTagIds(tagApi.courseTags.map((tag) => tag.id));
    selectedTagIds = assignedTagIds;
    initialTagIds = assignedTagIds;
  }

  function toggleTagSelection(tagId: string) {
    const selected = new Set(selectedTagIds);

    if (selected.has(tagId)) {
      selected.delete(tagId);
    } else {
      selected.add(tagId);
    }

    selectedTagIds = Array.from(selected);
    hasUnsavedChanges = true;
  }

  function removeSelectedTag(tagId: string) {
    selectedTagIds = selectedTagIds.filter((id) => id !== tagId);
    hasUnsavedChanges = true;
  }

  function widgetControl() {
    $handleOpenWidget.open = !$handleOpenWidget.open;
  }

  const downloadCourse = async () => {
    alert($t('course.navItem.settings.coming_soon'));
  };

  const deleteBannerImage = () => {
    $settings.bannerImage = '';
    hasUnsavedChanges = true;
  };

  let isUnlockingAll = $state(false);

  const lockedContentItems = $derived(collectLockedContentItems(courseApi.course));
  const isLiveClassCourse = $derived(courseApi.course?.type === 'LIVE_CLASS');
  const isSingleActivity = $derived(isSingleActivityCourse(courseApi.course));
  const showLockedContentNotice = $derived($settings.isPublished && lockedContentItems.length > 0);
  let openConvertModal = $state(false);
  let isConverting = $state(false);

  async function handleConvertToStandard() {
    const courseId = courseApi.course?.id;
    if (!courseId || isConverting) return;

    isConverting = true;
    try {
      const updated = await courseApi.update(courseId, { format: 'standard' }, { showSuccessToast: false });
      if (updated) {
        snackbar.success('snackbar.course_settings.success.converted_to_standard');
        await goto(resolve(`/courses/${courseId}/lessons`, {}));
      }
    } finally {
      isConverting = false;
      openConvertModal = false;
    }
  }

  async function handleUnlockAllContent() {
    const courseId = courseApi.course?.id;
    if (!courseId || lockedContentItems.length === 0 || isUnlockingAll) return;

    isUnlockingAll = true;
    const itemsToUnlock = [...lockedContentItems];
    const didUnlock = await contentApi.updateContent(
      courseId,
      itemsToUnlock.map((item) => ({ id: item.id, type: item.type, isUnlocked: true }))
    );

    if (didUnlock) {
      for (const item of itemsToUnlock) {
        courseApi.updateContentItem(item.id, item.type, { isUnlocked: true });
      }
      snackbar.success('snackbar.course_settings.success.unlocked_all_content');
    }

    isUnlockingAll = false;
  }

  async function handleDeleteCourse() {
    if (!courseApi.course) return;

    isDeleting = true;

    await courseApi.delete(courseApi.course.id, { isTemplate: courseApi.course.isTemplate });
    if (courseApi.success) {
      goto($currentOrgPath + '/courses');
    }

    isDeleting = false;
  }

  function onPublishToggle(checked: boolean) {
    if (!checked) {
      $settings.isPublished = false;
      hasUnsavedChanges = true;
      return;
    }

    if (
      isPublishedComplianceMissingDeadline({
        type: $settings.type,
        isPublished: true,
        deadline: $settings.certificate.deadline
      })
    ) {
      openCertificateDeadlineDialog = true;
      return;
    }

    // Otherwise, publish normally
    $settings.isPublished = true;
    $settings.allowSelfEnrollment = !$settings.isPrivate;
    hasUnsavedChanges = true;
  }

  let privacyBaseline = false;

  function onPrivateToggle(checked: boolean) {
    $settings.isPrivate = checked;
    if (checked) {
      $settings.allowSelfEnrollment = false;
    }
    hasUnsavedChanges = true;
  }

  function goToCompletionDeadline() {
    openCertificateDeadlineDialog = false;
    completionDeadlineTrigger += 1;
  }

  export async function handleSave() {
    if (!$settings.courseTitle) {
      errors.title = $t('snackbar.course_settings.error.title');
      return;
    }

    if (!$settings.courseDescription) {
      errors.description = $t('snackbar.course_settings.error.description');
      return;
    }

    if (
      $settings.type === 'LIVE_CLASS' &&
      Object.keys(getReminderRowErrors($settings.liveSessionReminders)).length > 0
    ) {
      snackbar.error('course.navItem.settings.live_session_reminders.validation.fix_errors');
      return;
    }

    if (Number(courseApi.course?.cost) > 0 && !(courseApi.course?.metadata?.paymentLink ?? '').trim()) {
      snackbar.error('course.navItem.landing_page.editor.pricing_form.payment_required');
      return;
    }

    try {
      let bannerImageUrl = $settings.bannerImage;

      // Upload image if avatar is provided
      if (avatar) {
        bannerImageUrl = await uploadImage(new File([avatar], avatar));
      }

      if (!courseApi.course) return;

      if (
        isPublishedComplianceMissingDeadline({
          type: $settings.type,
          isPublished: $settings.isPublished,
          deadline: $settings.certificate.deadline
        })
      ) {
        openCertificateDeadlineDialog = true;
        return;
      }

      if ($settings.isPublished && !courseApi.course.slug) {
        courseApi.course.slug = generateSlug($settings.courseTitle, { appendTimestamp: true });
      }

      const reminderOffsetsPayload = getReminderOffsetsPayload(courseApi.course);
      const metadataPayload = {
        ...(isObject(courseApi.course.metadata) ? courseApi.course.metadata : {}),
        ...reminderOffsetsPayload,
        grading: $settings.grading,
        lessonDownload: $settings.lessonDownload,
        allowSelfEnrollment: $settings.allowSelfEnrollment,
        allowMarkdownExport: $settings.allowMarkdownExport,
        isContentGroupingEnabled: $settings.isContentGroupingEnabled,
        progressionMode: $settings.progressionMode,
        commentsEnabled: $settings.commentsEnabled,
        welcomeEmailMessage: $settings.welcomeEmailMessage?.trim() ? $settings.welcomeEmailMessage : null
      } as NonNullable<Course['metadata']>;

      const updatedCourse = {
        title: $settings.courseTitle,
        description: $settings.courseDescription,
        type: $settings.type,
        bannerImage: bannerImageUrl,
        bannerImageAlt: $settings.bannerImageAlt.trim() || null,
        estimatedMinutes: $settings.estimatedMinutes,
        isPublished: $settings.isPublished,
        enrollOnlyInLearningPath: $settings.enrollOnlyInLearningPath,
        ...($settings.isPrivate !== privacyBaseline ? { isPrivate: $settings.isPrivate } : {}),
        metadata: metadataPayload,
        slug: courseApi.course.slug ?? undefined,
        compliance:
          $settings.type === 'COMPLIANCE' ? (courseApi.course.compliance ?? DEFAULT_COMPLIANCE_SETTINGS) : undefined,
        callout: $settings.type === 'PUBLIC' ? sanitizeCalloutForSave($settings.callout) : null,
        certificate: {
          ...(courseApi.course.certificate ?? {}),
          deadline: $settings.certificate.deadline
        }
      };

      const normalizedSelectedTagIds = normalizeTagIds(selectedTagIds);
      const hasTagChanges = !areSameTagIds(normalizedSelectedTagIds, initialTagIds);

      const updatePayload = {
        ...updatedCourse,
        ...(hasTagChanges ? { tagIds: normalizedSelectedTagIds } : {})
      };

      const draftAtSave = JSON.stringify({
        settings: $settings,
        tagIds: [...selectedTagIds].sort(),
        avatar
      });

      const privacyAtSave = $settings.isPrivate;
      const response = await courseApi.update(courseApi.course.id, updatePayload, {
        showSuccessToast: !hasTagChanges
      });

      if (courseApi.success && response) {
        const draftUnchanged =
          JSON.stringify({ settings: $settings, tagIds: [...selectedTagIds].sort(), avatar }) === draftAtSave;

        privacyBaseline = !!courseApi.course.isPrivate;

        if ($settings.isPrivate === privacyAtSave) {
          $settings.isPrivate = privacyBaseline;

          if ($settings.isPrivate && $settings.type === 'PUBLIC') {
            $settings.type = (courseApi.course.type as TCourseType) || 'SELF_PACED';
            publicConversionFlow.cancel();
          }
        }

        if (hasTagChanges) {
          // The server stored the submitted tags; keep the user's newer toggles selected.
          initialTagIds = normalizedSelectedTagIds;
          if (draftUnchanged) {
            selectedTagIds = normalizedSelectedTagIds;
          }
        }

        if (draftUnchanged) {
          hasUnsavedChanges = false;
        }
      }
    } catch (error) {
      console.error(error);
      snackbar.error();
    }
  }

  const generateNewCourseLink = async () => {
    if (!courseApi.course || isGeneratingLink) return;

    isGeneratingLink = true;
    try {
      const newSlug = generateSlug(courseApi.course.title, { appendTimestamp: true });
      const response = await courseApi.update(courseApi.course.id, { slug: newSlug }, { showSuccessToast: false });

      if (courseApi.success && response) {
        courseApi.course.slug = response.slug ?? newSlug;
        snackbar.success('snackbar.course_settings.success.link_generated');
      }
    } catch (error) {
      console.error(error);
      snackbar.error();
    } finally {
      isGeneratingLink = false;
    }
  };

  async function setDefault(course: Course) {
    if (!course || !Object.keys(course).length) return;

    privacyBaseline = !!course.isPrivate;

    if (course.isPrivate && publicConversionFlow.isActive && publicConversionFlow.courseId === course.id) {
      publicConversionFlow.cancel();
    }

    const isConversionFlowActive = publicConversionFlow.isActive && publicConversionFlow.courseId === course.id;

    untrack(() => {
      settings.set({
        courseTitle: course.title,
        type:
          isConversionFlowActive && !course.isPrivate
            ? ('PUBLIC' as TCourseType)
            : (course.type as TCourseType) || ('SELF_PACED' as TCourseType),
        courseDescription: course.description,
        bannerImage: course.bannerImage || '',
        bannerImageAlt: course.bannerImageAlt ?? '',
        estimatedMinutes: course.estimatedMinutes ?? null,
        grading: !!course.metadata?.grading,
        lessonDownload: !!course.metadata?.lessonDownload,
        allowMarkdownExport: !!course.metadata?.allowMarkdownExport,
        isPublished: !!course.isPublished,
        enrollOnlyInLearningPath: !!course.enrollOnlyInLearningPath,
        isPrivate: !!course.isPrivate,
        allowSelfEnrollment: !course.isPrivate && isSelfEnrollmentAllowed(course.metadata),
        isContentGroupingEnabled: course.metadata?.isContentGroupingEnabled ?? true,
        progressionMode: course.metadata?.progressionMode ?? 'free',
        commentsEnabled: course.metadata?.commentsEnabled ?? true,
        callout: normalizeCallout(course.callout),
        welcomeEmailMessage: course.metadata?.welcomeEmailMessage ?? '',
        liveSessionReminders: resolveLiveSessionReminderOffsets(course.metadata?.liveSessionReminderOffsetsMinutes).map(
          createReminderRow
        ),
        certificate: {
          deadline: course.certificate?.deadline ?? null
        }
      });
    });
  }

  function getReminderOffsetsPayload(course: Course) {
    if ($settings.type !== 'LIVE_CLASS') return {};

    const nextOffsets = reminderRowsToOffsets($settings.liveSessionReminders);
    const currentOffsets = resolveLiveSessionReminderOffsets(course.metadata?.liveSessionReminderOffsetsMinutes);
    const isUnchanged =
      nextOffsets.length === currentOffsets.length &&
      nextOffsets.every((offsetMinutes) => currentOffsets.includes(offsetMinutes));
    if (isUnchanged) return {};

    return { liveSessionReminderOffsetsMinutes: nextOffsets };
  }

  export function handleDiscard() {
    if (!courseApi.course) return;

    publicConversionFlow.cancel();
    setDefault(courseApi.course);
    selectedTagIds = [...initialTagIds];
    avatar = undefined;
    errors = { title: undefined, description: undefined };
    delete courseApi.errors.type;
    hasUnsavedChanges = false;
  }

  function sanitizeCalloutForSave(value: typeof $settings.callout) {
    if (!value) return null;

    const title = value.title.trim();
    const description = value.description.trim();
    const buttonLabel = value.buttonLabel.trim();
    const buttonUrl = value.buttonUrl.trim();
    const animation = value.animation ?? 'waves';

    if (!title && !description && !buttonLabel && !buttonUrl) return null;

    return { title, description, buttonLabel, buttonUrl, animation };
  }

  function normalizeCallout(value: unknown): typeof $settings.callout {
    if (!value || typeof value !== 'object') return null;

    const candidate = value as Record<string, unknown>;
    if (
      typeof candidate.title !== 'string' ||
      typeof candidate.description !== 'string' ||
      typeof candidate.buttonLabel !== 'string' ||
      typeof candidate.buttonUrl !== 'string'
    ) {
      return null;
    }

    const animation =
      candidate.animation === 'dotted' || candidate.animation === 'none' || candidate.animation === 'waves'
        ? candidate.animation
        : 'waves';

    return {
      title: candidate.title,
      description: candidate.description,
      buttonLabel: candidate.buttonLabel,
      buttonUrl: candidate.buttonUrl,
      animation
    };
  }

  // Initialize course from page data
  $effect(() => {
    const courseData = $page.data?.course;
    const courseId = $page.data?.courseId;
    if (courseData && courseId && !courseApi.course) {
      courseApi.course = courseData;
    }
  });

  $effect(() => {
    const course = courseApi.course;
    if (course?.id && initializedCourseId !== course.id) {
      initializedCourseId = course.id;
      publicConversionFlow.restoreForCourse(course.id);
      setDefault(course);
    }
  });

  $effect(() => {
    if ($settings.type === 'PUBLIC' && $settings.callout === null) {
      settings.update((prev) => ({
        ...prev,
        callout: { title: '', description: '', buttonLabel: '', buttonUrl: '', animation: 'waves' }
      }));
    }
  });

  $effect(() => {
    const courseId = courseApi.course?.id;

    if (!courseId || loadedCourseTagsForId === courseId) {
      return;
    }

    loadCourseTags(courseId);
  });

  const selectedTagChips = $derived.by(() => {
    const allTags = tagApi.tagGroups.flatMap((group) =>
      group.tags.map((tag) => ({
        ...tag,
        category: group.name
      }))
    );

    const tagById = new Map(allTags.map((tag) => [tag.id, tag]));

    const selected: (typeof allTags)[number][] = [];

    for (const tagId of selectedTagIds) {
      const existing = tagById.get(tagId);
      if (existing) {
        selected.push(existing);
        continue;
      }

      const assigned = tagApi.courseTags.find((tag) => tag.id === tagId);
      if (assigned) {
        selected.push({
          ...assigned,
          category: '',
          courseCount: 1
        });
      }
    }

    return selected;
  });

  const hasAnyTagsCreated = $derived(tagApi.tagGroups.some((group) => group.tags.length > 0));

  let courseLink = $derived(courseApi.course?.slug ? `${$currentOrgDomain}/course/${courseApi.course.slug}` : '#');
  const landingPageHref = $derived(
    courseApi.course?.id ? resolve(getNavItemRoute(courseApi.course.id, 'landingpage'), {}) : '#'
  );

  const PEOPLE_LINK_MARKER = '@@people@@';

  const peoplePageHref = $derived(courseApi.course?.id ? resolve(`/courses/${courseApi.course.id}/people`, {}) : '#');

  const selfEnrollmentAccessParts = $derived.by(() => {
    const accessText = $t('course.navItem.settings.access', { people: PEOPLE_LINK_MARKER });
    const [before = '', after = ''] = accessText.split(PEOPLE_LINK_MARKER);

    return { before, after };
  });

  // Completion rules change the certificate settings, which the API only accepts on plans with certificates.
  const areCompletionRulesLocked = $derived(!$canUseCertificates);

  const cameFromCertificateSettings = $derived(
    $page.url.searchParams.get(NAVIGATION_SOURCE_PARAM) === NAVIGATION_SOURCE.CERTIFICATE_SETTINGS
  );

  const certificateSettingsHref = $derived(
    courseApi.course?.id
      ? resolve(buildRoutePath(ROUTE_NAME.COURSE_CERTIFICATE, { id: courseApi.course.id, tab: 'settings' }), {})
      : undefined
  );

  function isoToDatetimeLocal(iso: string | null | undefined): string {
    if (!iso) return '';

    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';

    const pad = (n: number) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  function onCompletionDeadlineChange(e: Event) {
    const value = (e.currentTarget as HTMLInputElement).value;
    $settings.certificate.deadline = value ? new Date(value).toISOString() : null;
    delete courseApi.errors['certificate.deadline'];
    hasUnsavedChanges = true;
  }
</script>

<UnsavedChanges bind:hasUnsavedChanges />

<DeleteModal onDelete={handleDeleteCourse} bind:open={openDeleteModal} />

<CertificateDeadlineRequiredDialog bind:open={openCertificateDeadlineDialog} onGoToDeadline={goToCompletionDeadline} />

<div class="flex w-full flex-col gap-8">
  <SettingsCard id="general" title={$t('course.navItem.settings.general_card_title')}>
    <Field.Group>
      <Field.Field id="cover-image" class="scroll-mt-24">
        <div class="flex flex-col items-start gap-4 sm:flex-row">
          <img
            alt={$settings.bannerImageAlt.trim() || $t('course.navItem.settings.cover_image')}
            src={$settings.bannerImage ? $settings.bannerImage : '/images/course-default-image.webp'}
            class="h-[120px] w-[168px] rounded-md border object-cover"
          />
          <div class="flex min-w-0 flex-1 flex-col gap-2">
            <Field.Label>
              <a href="#cover-image" class="hover:underline">{$t('course.navItem.settings.cover_image')}</a>
            </Field.Label>
            <Field.Description>{$t('course.navItem.settings.optional_image')}</Field.Description>
            <div class="flex items-center gap-2">
              <Button variant="secondary" onclick={widgetControl}>
                {$t('course.navItem.settings.replace')}
              </Button>
              <Button variant="outline" onclick={deleteBannerImage}>
                {$t('course.navItem.settings.remove')}
              </Button>
            </div>
          </div>
        </div>
        {#if $handleOpenWidget.open}
          <UploadWidget
            bind:imageURL={$settings.bannerImage}
            onchange={() => {
              hasUnsavedChanges = true;
            }}
          />
        {/if}
      </Field.Field>

      <div id="cover-image-alt" class="scroll-mt-24">
        <InputField
          name="banner-image-alt"
          label={$t('course.navItem.settings.cover_image_alt.label')}
          placeholder={$t('course.navItem.settings.cover_image_alt.placeholder')}
          helperMessage={$t('course.navItem.settings.cover_image_alt.helper')}
          className="w-full"
          bind:value={$settings.bannerImageAlt}
          errorMessage={courseApi.errors?.bannerImageAlt}
          onInput={() => {
            delete courseApi.errors.bannerImageAlt;
            hasUnsavedChanges = true;
          }}
          testId="course-settings-banner-alt"
        />
      </div>

      <div id="course-title" class="scroll-mt-24">
        <InputField
          label={$t('course.navItem.settings.course_title')}
          placeholder={$t('course.navItem.settings.course_title_placeholder')}
          className="w-full"
          isRequired
          bind:value={$settings.courseTitle}
          errorMessage={errors?.title || courseApi.errors?.title}
          onInput={() => {
            errors.title = undefined;
            delete courseApi.errors.title;
            hasUnsavedChanges = true;
          }}
        />
      </div>

      <div id="course-description" class="scroll-mt-24">
        <TextareaField
          label={$t('course.navItem.settings.course_description')}
          placeholder={$t('course.navItem.settings.placeholder')}
          className="w-full"
          isRequired
          bind:value={$settings.courseDescription}
          errorMessage={errors?.description || courseApi.errors?.description}
          oninput={() => {
            errors.description = undefined;
            delete courseApi.errors.description;
            hasUnsavedChanges = true;
          }}
          onchange={() => {
            errors.description = undefined;
            delete courseApi.errors.description;
            hasUnsavedChanges = true;
          }}
        />
      </div>

      <div id="estimated-minutes" class="scroll-mt-24">
        <NumberField
          label={$t('course.navItem.settings.estimated_minutes.label')}
          placeholder={$t('course.navItem.settings.estimated_minutes.placeholder')}
          helperMessage={$t('course.navItem.settings.estimated_minutes.helper')}
          className="w-full sm:max-w-xs"
          integer
          allowEmpty
          min={1}
          max={100000}
          bind:value={$settings.estimatedMinutes}
          errorMessage={courseApi.errors?.estimatedMinutes}
          onValueChange={() => {
            delete courseApi.errors.estimatedMinutes;
            hasUnsavedChanges = true;
          }}
          testId="course-settings-estimated-minutes"
        />
      </div>

      <AttentionHighlight id="course-type" scrollBlock="center" class="scroll-mt-24">
        <Field.Field id="course-type" class="scroll-mt-24">
          <Field.Label>
            <a href="#course-type" class="hover:underline">{$t('course.navItem.settings.type')}</a>
          </Field.Label>
          <Field.Description>
            {$t('course.navItem.settings.course_type_desc')}
            <a
              href="https://classroomio.com/help/create-and-deliver/course-types"
              target="_blank"
              rel="noopener noreferrer"
              class="ui:text-primary underline"
            >
              {$t('course.navItem.settings.course_type_learn_more')}
            </a>
          </Field.Description>

          <Select.Root
            type="single"
            value={$settings.type}
            disabled={isSingleActivity}
            onValueChange={(value) => {
              if (!value) return;
              $settings.type = value as TCourseType;
              if (value !== 'PUBLIC') {
                delete courseApi.errors.type;
                courseApi.publicConversionOffenders = [];
                publicConversionFlow.cancel();
              }
              hasUnsavedChanges = true;
            }}
          >
            <Select.Trigger class="w-full">
              {$t(`course.navItem.settings.${$settings.type.toLowerCase()}`)}
            </Select.Trigger>
            <Select.Content>
              <Select.Group>
                <Select.Item value="SELF_PACED" label={$t('course.navItem.settings.self_paced')}>
                  {$t('course.navItem.settings.self_paced')}
                </Select.Item>
                {#if !isSingleActivity}
                  <Select.Item value="LIVE_CLASS" label={$t('course.navItem.settings.live_class')}>
                    {$t('course.navItem.settings.live_class')}
                  </Select.Item>
                  <Select.Item value="COMPLIANCE" label={$t('course.navItem.settings.compliance')}>
                    {$t('course.navItem.settings.compliance')}
                  </Select.Item>
                  <Select.Item
                    value="PUBLIC"
                    label={$t('course.navItem.settings.public')}
                    disabled={$settings.isPrivate}
                  >
                    {$t('course.navItem.settings.public')}
                  </Select.Item>
                {/if}
              </Select.Group>
            </Select.Content>
          </Select.Root>

          {#if $settings.isPrivate}
            <Field.Description>{$t('course.navItem.settings.private.public_type_blocked')}</Field.Description>
          {/if}

          {#if publicConversionFlow.isActive && publicConversionFlow.courseId === courseApi.course?.id && publicConversionFlow.offenders.length > 0}
            {#if courseApi.course}
              <PublicConversionSettingsCard
                class="mt-4"
                course={courseApi.course}
                offenders={publicConversionFlow.offenders}
                disabled={hasUnsavedChanges}
                onCancel={() => {
                  if (courseApi.course) {
                    $settings.type = (courseApi.course.type as TCourseType) || 'SELF_PACED';
                    delete courseApi.errors.type;
                    publicConversionFlow.cancel();
                    hasUnsavedChanges = false;
                  }
                }}
              />
            {/if}
          {:else if courseApi.errors.type}
            <p class="ui:text-destructive/90 mt-2 text-sm">{courseApi.errors.type}</p>
          {/if}
        </Field.Field>
      </AttentionHighlight>

      <Field.Field id="share" class="scroll-mt-24">
        <Field.Label class="justify-between">
          <a href="#share" class="hover:underline">{$t('course.navItem.settings.link')}</a>
          {#if courseApi.course?.slug}
            <div class="flex items-center gap-1">
              <IconButton
                onclick={generateNewCourseLink}
                loading={isGeneratingLink}
                tooltip={$t('course.navItem.settings.generate_link')}
              >
                <RotateCcwIcon size={16} />
              </IconButton>
              <IconButton
                href={courseLink}
                target="_blank"
                disabled={isGeneratingLink || !courseApi.course?.slug}
                tooltip={$t('course.navItem.settings.open_link')}
              >
                <ArrowUpRightIcon size={16} />
              </IconButton>
            </div>
          {/if}
        </Field.Label>

        {#if courseApi.course?.slug}
          <div class="flex items-center justify-between rounded-md border p-1">
            <p class="min-w-0 truncate text-sm">{courseLink}</p>
            <IconButton
              onclick={() => {
                copyToClipboard(courseLink);
              }}
              disabled={isGeneratingLink}
              tooltip={$t('course.navItem.settings.copy_link')}
            >
              <Copy size={16} />
            </IconButton>
          </div>
        {:else}
          <Field.Description>{$t('course.navItem.settings.setup_landing_for_link')}</Field.Description>
          <Button variant="secondary" href={landingPageHref} class="w-fit">
            {$t('course.navItem.settings.setup_landing_page')}
          </Button>
        {/if}
      </Field.Field>

      <Field.Field id="tags" class="scroll-mt-24">
        <Field.Label>
          <a href="#tags" class="hover:underline">{$t('course.navItem.settings.tags.title')}</a>
        </Field.Label>
        <Field.Description>{$t('course.navItem.settings.tags.description')}</Field.Description>
        <div class="space-y-3">
          <div class="flex flex-wrap items-center gap-2">
            {#if !selectedTagChips.length && !hasAnyTagsCreated}
              <p class="ui:text-muted-foreground text-sm">{$t('course.navItem.settings.tags.none_created')}</p>
            {:else if !selectedTagChips.length}
              <p class="ui:text-muted-foreground text-sm">{$t('course.navItem.settings.tags.empty')}</p>
            {:else}
              {#each selectedTagChips as tag (tag.id)}
                <Badge variant="outline" class="flex items-center gap-2">
                  <span
                    class="inline-block h-2.5 w-2.5 rounded-full border"
                    style={`background-color: ${tag.color}`}
                    aria-hidden="true"
                  ></span>
                  <span>{tag.name}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    class="h-5 w-5"
                    onclick={() => removeSelectedTag(tag.id)}
                  >
                    <XIcon />
                  </Button>
                </Badge>
              {/each}
            {/if}

            <CourseTagPicker
              tagGroups={tagApi.tagGroups}
              {selectedTagIds}
              bind:open={isTagPopoverOpen}
              onTagToggle={toggleTagSelection}
              onTagCreated={toggleTagSelection}
            />
          </div>
        </div>
      </Field.Field>

      <SettingsSeparator />

      <Field.Field id="welcome-email" class="scroll-mt-24">
        <Field.Label>
          <a href="#welcome-email" class="hover:underline">{$t('course.navItem.settings.welcome_email.title')}</a>
        </Field.Label>
        <Field.Description>{$t('course.navItem.settings.welcome_email.description')}</Field.Description>
        <TextEditor
          content={$settings.welcomeEmailMessage}
          placeholder={$t('course.navItem.settings.welcome_email.placeholder')}
          class="w-full"
          editorClass="h-auto! max-h-[200px] min-h-[120px]"
          onChange={(text) => {
            $settings.welcomeEmailMessage = text;
            hasUnsavedChanges = true;
          }}
        />
      </Field.Field>
    </Field.Group>
  </SettingsCard>

  <AttentionHighlight
    id={ROUTE_SECTIONS[ROUTE_NAME.COURSE_SETTINGS].COMPLETION_RULES}
    scrollBlock="start"
    class="scroll-mt-24"
  >
    <SettingsCard
      hash={ROUTE_SECTIONS[ROUTE_NAME.COURSE_SETTINGS].COMPLETION_RULES}
      title={$t('course.navItem.settings.completion_rules_card_title')}
      description={$t('course.navItem.settings.completion_rules_card_desc')}
    >
      <Field.Group class="gap-4">
        {#if cameFromCertificateSettings && certificateSettingsHref}
          <div class="-my-2">
            <BackButton
              href={certificateSettingsHref}
              label={$t('course.navItem.settings.back_to_certificate_settings')}
              class="px-2! py-2!"
              testId="course-settings-back-to-certificate-settings"
            />
          </div>
        {/if}

        {#if areCompletionRulesLocked}
          <UpgradeBanner>{$t('course.certification.completion_rules_upgrade')}</UpgradeBanner>
        {/if}

        {#if !isSingleActivity}
          <Field.Field id="progression-mode" class="scroll-mt-24">
            <Field.Label>
              <a href="#progression-mode" class="hover:underline"
                >{$t('course.navItem.settings.progression_mode_title')}</a
              >
            </Field.Label>
            <Field.Description>{$t('course.navItem.settings.progression_mode_description')}</Field.Description>
            <RadioGroup.Root
              value={$settings.progressionMode}
              onValueChange={(value) => {
                if (value === 'free' || value === 'sequential') {
                  $settings.progressionMode = value;
                  hasUnsavedChanges = true;
                }
              }}
            >
              <div class="flex flex-col gap-3">
                <div class="flex items-center gap-2">
                  <RadioGroup.Item value="free" id="progression-free" />
                  <Label for="progression-free">{$t('course.navItem.settings.progression_mode_free')}</Label>
                </div>
                <div class="flex items-center gap-2">
                  <RadioGroup.Item value="sequential" id="progression-sequential" />
                  <Label for="progression-sequential">{$t('course.navItem.settings.progression_mode_sequential')}</Label
                  >
                </div>
              </div>
            </RadioGroup.Root>
          </Field.Field>

          <SettingsSeparator />
        {/if}

        <AttentionHighlight
          id={ROUTE_SECTIONS[ROUTE_NAME.COURSE_SETTINGS].COMPLETION_DEADLINE}
          trigger={completionDeadlineTrigger}
          class="scroll-mt-24"
        >
          <Field.Field class="scroll-mt-24">
            <Field.Label>
              <a href="#{ROUTE_SECTIONS[ROUTE_NAME.COURSE_SETTINGS].COMPLETION_DEADLINE}" class="hover:underline">
                {$t('course.navItem.settings.completion_deadline_label')}
              </a>
            </Field.Label>
            <Input
              id="course-completion-deadline"
              type="datetime-local"
              class="w-full"
              value={isoToDatetimeLocal($settings.certificate.deadline)}
              onchange={onCompletionDeadlineChange}
              disabled={areCompletionRulesLocked}
            />
            <Field.Description>{$t('course.navItem.settings.completion_deadline_helper')}</Field.Description>
            {#if courseApi.errors['certificate.deadline']}
              <Field.Error>{courseApi.errors['certificate.deadline']}</Field.Error>
            {/if}
          </Field.Field>
        </AttentionHighlight>
      </Field.Group>
    </SettingsCard>
  </AttentionHighlight>

  {#if $settings.type === 'LIVE_CLASS' && courseApi.course?.id}
    <SettingsCard
      id="live-session-reminders"
      title={$t('course.navItem.settings.live_session_reminders.legend')}
      description={$t('course.navItem.settings.live_session_reminders.description')}
    >
      <Field.Group>
        <ReminderPicker
          bind:rows={$settings.liveSessionReminders}
          onchange={() => {
            hasUnsavedChanges = true;
          }}
        />

        <SettingsSeparator />

        <DeliveryLogSheet courseId={courseApi.course.id} timezone={courseApi.course.metadata?.sessionTimezone} />
      </Field.Group>
    </SettingsCard>
  {/if}

  <SettingsCard id="content" title={$t('course.navItem.settings.content_card_title')}>
    <Field.Group>
      {#if !isSingleActivity}
        <Field.Field class="scroll-mt-24" orientation="horizontal">
          <Field.Content>
            <Field.Label for="content-grouping">
              <a href="#content-grouping" class="hover:underline"
                >{$t('course.navItem.settings.content_grouping_title')}</a
              >
            </Field.Label>
            <Field.Description>{$t('course.navItem.settings.content_grouping_description')}</Field.Description>
          </Field.Content>
          <Switch
            id="content-grouping"
            checked={$settings.isContentGroupingEnabled}
            onCheckedChange={(checked) => {
              $settings.isContentGroupingEnabled = checked;
              hasUnsavedChanges = true;
            }}
          />
        </Field.Field>

        <SettingsSeparator />
      {/if}

      <AttentionHighlight id={ROUTE_SECTIONS[ROUTE_NAME.COURSE_SETTINGS].COURSE_COMMENTS} class="scroll-mt-24">
        <Field.Field orientation="horizontal" class="scroll-mt-24">
          <Field.Content>
            <Field.Label>
              <a href="#{ROUTE_SECTIONS[ROUTE_NAME.COURSE_SETTINGS].COURSE_COMMENTS}" class="hover:underline"
                >{$t('course.navItem.settings.comments.title')}</a
              >
            </Field.Label>
            <Field.Description>{$t('course.navItem.settings.comments.description')}</Field.Description>
          </Field.Content>
          <Switch
            id="course-comments"
            checked={$settings.commentsEnabled}
            onCheckedChange={(checked) => {
              $settings.commentsEnabled = checked;
              hasUnsavedChanges = true;
            }}
          />
        </Field.Field>
      </AttentionHighlight>
    </Field.Group>
  </SettingsCard>

  {#if $settings.type === 'PUBLIC' && $settings.callout}
    <SettingsCard
      id="callout"
      title={$t('course.navItem.settings.callout.legend')}
      description={$t('course.navItem.settings.callout.description')}
    >
      <Field.Group>
        <Field.Field>
          <Field.Label>{$t('course.navItem.settings.callout.title_label')}</Field.Label>
          <InputField
            bind:value={$settings.callout.title}
            onInput={() => (hasUnsavedChanges = true)}
            placeholder={$t('course.navItem.settings.callout.title_placeholder')}
          />
        </Field.Field>

        <Field.Field>
          <Field.Label>{$t('course.navItem.settings.callout.description_label')}</Field.Label>
          <TextareaField
            bind:value={$settings.callout.description}
            oninput={() => (hasUnsavedChanges = true)}
            rows={3}
            placeholder={$t('course.navItem.settings.callout.description_placeholder')}
          />
        </Field.Field>

        <Field.Field>
          <Field.Label>{$t('course.navItem.settings.callout.button_label')}</Field.Label>
          <InputField
            bind:value={$settings.callout.buttonLabel}
            onInput={() => (hasUnsavedChanges = true)}
            placeholder={$t('course.navItem.settings.callout.button_label_placeholder')}
          />
        </Field.Field>

        <Field.Field>
          <Field.Label>{$t('course.navItem.settings.callout.button_url_label')}</Field.Label>
          <InputField
            bind:value={$settings.callout.buttonUrl}
            onInput={() => (hasUnsavedChanges = true)}
            placeholder={$t('course.navItem.settings.callout.button_url_placeholder')}
            type="url"
          />
        </Field.Field>

        <Field.Field>
          <Field.Label>{$t('course.navItem.settings.callout.animation_label')}</Field.Label>
          <Field.Description>
            {$t('course.navItem.settings.callout.animation_description')}
          </Field.Description>
          <RadioGroup.Root
            value={$settings.callout.animation ?? 'waves'}
            onValueChange={(value) => {
              if (!$settings.callout) return;
              const next = value === 'dotted' || value === 'none' ? value : 'waves';
              settings.update((prev) =>
                prev.callout ? { ...prev, callout: { ...prev.callout, animation: next } } : prev
              );
              hasUnsavedChanges = true;
            }}
            class="mt-1 flex flex-col gap-2"
          >
            <Field.Field orientation="horizontal">
              <RadioGroup.Item value="waves" id="callout-animation-waves" />
              <Label for="callout-animation-waves">
                {$t('course.navItem.settings.callout.animation_waves')}
              </Label>
            </Field.Field>
            <Field.Field orientation="horizontal">
              <RadioGroup.Item value="dotted" id="callout-animation-dotted" />
              <Label for="callout-animation-dotted">
                {$t('course.navItem.settings.callout.animation_dotted')}
              </Label>
            </Field.Field>
            <Field.Field orientation="horizontal">
              <RadioGroup.Item value="none" id="callout-animation-none" />
              <Label for="callout-animation-none">
                {$t('course.navItem.settings.callout.animation_none')}
              </Label>
            </Field.Field>
          </RadioGroup.Root>
        </Field.Field>

        <Field.Field>
          <Button
            variant="outline"
            size="sm"
            onclick={() => {
              settings.update((prev) => ({ ...prev, callout: null }));
              hasUnsavedChanges = true;
            }}
          >
            {$t('course.navItem.settings.callout.clear')}
          </Button>
        </Field.Field>
      </Field.Group>
    </SettingsCard>
  {/if}

  <SettingsCard id="access" title={$t('course.navItem.settings.access_card_title')}>
    <Field.Group>
      {#if !courseApi.course?.isTemplate}
        <Field.Set id="self-enrollment" class="scroll-mt-24">
          <Field.Field orientation="horizontal">
            <Field.Content>
              <Field.Label for="allow-self-enrollment">
                <a href="#self-enrollment" class="hover:underline">{$t('course.navItem.settings.allow')}</a>
              </Field.Label>
              <Field.Description>
                {selfEnrollmentAccessParts.before}<a
                  href={peoplePageHref}
                  data-testid="course-settings-people-link"
                  class="ui:text-primary">{$t('course.navItem.settings.access_people')}</a
                >{selfEnrollmentAccessParts.after}
              </Field.Description>
            </Field.Content>
            <Switch
              id="allow-self-enrollment"
              checked={$settings.allowSelfEnrollment}
              disabled={$settings.isPrivate}
              onCheckedChange={(checked) => {
                $settings.allowSelfEnrollment = checked;
                hasUnsavedChanges = true;
              }}
            />
          </Field.Field>
        </Field.Set>

        <SettingsSeparator />

        <Field.Set id="enroll-only-in-learning-path" class="scroll-mt-24">
          <Field.Field orientation="horizontal">
            <Field.Content>
              <Field.Label for="requires-learning-path">
                <a href="#enroll-only-in-learning-path" class="hover:underline">
                  {$t('course.navItem.settings.enroll_only_in_learning_path')}
                </a>
              </Field.Label>
              <Field.Description>{$t('course.navItem.settings.enroll_only_in_learning_path_desc')}</Field.Description>
            </Field.Content>
            <Switch
              id="requires-learning-path"
              data-testid="course-settings-requires-learning-path"
              checked={$settings.enrollOnlyInLearningPath}
              onCheckedChange={(checked) => {
                $settings.enrollOnlyInLearningPath = checked;
                hasUnsavedChanges = true;
              }}
            />
          </Field.Field>
        </Field.Set>

        <SettingsSeparator />
      {/if}

      {#if !courseApi.course?.isTemplate}
        <Field.Set id="private" class="scroll-mt-24">
          <Field.Field orientation="horizontal">
            <Field.Content>
              <Field.Label for="is-private">{$t('course.navItem.settings.private.label')}</Field.Label>
              <Field.Description>
                {$settings.type === 'PUBLIC'
                  ? $t('course.navItem.settings.private.public_type_blocked')
                  : $t('course.navItem.settings.private.description')}
              </Field.Description>
            </Field.Content>
            <Switch
              id="is-private"
              checked={$settings.isPrivate}
              disabled={$settings.type === 'PUBLIC'}
              onCheckedChange={onPrivateToggle}
            />
          </Field.Field>
        </Field.Set>

        <SettingsSeparator />

        <Field.Set id="publish" class="scroll-mt-24">
          <AttentionHighlight id="publish">
            <Field.Field orientation="horizontal">
              <Field.Content>
                <Field.Label for="is-published">
                  <a href="#publish" class="hover:underline">{$t('course.navItem.settings.publish')}</a>
                </Field.Label>
                <Field.Description>{$t('course.navItem.settings.determines')}</Field.Description>
              </Field.Content>
              <Switch id="is-published" checked={$settings.isPublished} onCheckedChange={onPublishToggle} />
            </Field.Field>
          </AttentionHighlight>

          {#if showLockedContentNotice}
            <Alert.Root variant={isLiveClassCourse ? 'information' : 'warning'}>
              <LockOpenIcon />
              <Alert.Title>
                {$t('course.navItem.settings.locked_content.title', { count: lockedContentItems.length })}
              </Alert.Title>
              <Alert.Description>
                {isLiveClassCourse
                  ? $t('course.navItem.settings.locked_content.description_live')
                  : $t('course.navItem.settings.locked_content.description')}
                <Button
                  variant="outline"
                  size="sm"
                  class="mt-2 w-fit"
                  loading={isUnlockingAll}
                  disabled={isUnlockingAll}
                  onclick={handleUnlockAllContent}
                >
                  {$t('course.navItem.settings.locked_content.unlock_all')}
                </Button>
              </Alert.Description>
            </Alert.Root>
          {/if}
        </Field.Set>

        <SettingsSeparator />
      {/if}

      {#if !$canDownloadCourseContent}
        <UpgradeBanner visible>{$t('upgrade.download_lessons')}</UpgradeBanner>
      {:else}
        <Field.Field class="scroll-mt-24" orientation="horizontal">
          <Field.Content>
            <Field.Label for="lesson-download">
              <a href="#lesson-download" class="hover:underline">{$t('course.navItem.settings.lesson_download')}</a>
            </Field.Label>
            <Field.Description>{$t('course.navItem.settings.available')}</Field.Description>
          </Field.Content>
          <Switch
            id="lesson-download"
            checked={$settings.lessonDownload}
            onCheckedChange={(checked) => {
              $settings.lessonDownload = checked;
              hasUnsavedChanges = true;
            }}
          />
        </Field.Field>
      {/if}

      <SettingsSeparator />

      {#if !$canDownloadCourseContent}
        <UpgradeBanner visible>{$t('upgrade.download_course')}</UpgradeBanner>
      {:else}
        <Field.Field id="course-download" class="scroll-mt-24" orientation="horizontal">
          <Field.Content>
            <Field.Label>
              <a href="#course-download" class="hover:underline">{$t('course.navItem.settings.course_download')}</a>
            </Field.Label>
            <Field.Description>{$t('course.navItem.settings.course_avail')}</Field.Description>
          </Field.Content>
          <Button variant="outline" onclick={downloadCourse} disabled={isLoading} loading={isLoading}>
            {$t('course.navItem.settings.download')}
          </Button>
        </Field.Field>
      {/if}

      <SettingsSeparator />

      <Field.Field id="markdown-export" class="scroll-mt-24" orientation="horizontal">
        <Field.Content>
          <Field.Label for="allow-markdown-export">
            <a href="#markdown-export" class="hover:underline">{$t('course.navItem.settings.allow_markdown_export')}</a>
          </Field.Label>
          <Field.Description>{$t('course.navItem.settings.allow_markdown_export_description')}</Field.Description>
        </Field.Content>
        <Switch
          id="allow-markdown-export"
          checked={$settings.allowMarkdownExport}
          onCheckedChange={(checked) => {
            $settings.allowMarkdownExport = checked;
            hasUnsavedChanges = true;
          }}
        />
      </Field.Field>
    </Field.Group>
  </SettingsCard>

  <TemplateSettingsSection />

  {#if isSingleActivity}
    <SettingsCard
      id="convert"
      title={$t('course.navItem.settings.convert_card_title')}
      description={$t('course.navItem.settings.convert_card_description')}
    >
      <Button variant="outline" onclick={() => (openConvertModal = true)} class="w-fit!">
        {$t('course.navItem.settings.convert_card_cta')}
      </Button>
    </SettingsCard>

    <Dialog.Root bind:open={openConvertModal}>
      <Dialog.Content class="w-96 p-6">
        <Dialog.Header class="p-2">
          <Dialog.Title>{$t('course.navItem.settings.convert_confirm_title')}</Dialog.Title>
          <Dialog.Description>
            {$t('course.navItem.settings.convert_confirm_body')}
          </Dialog.Description>
        </Dialog.Header>
        <div class="mt-6 flex items-center justify-between">
          <Button variant="outline" onclick={() => (openConvertModal = false)} disabled={isConverting}>
            {$t('delete_modal.no')}
          </Button>
          <Button onclick={handleConvertToStandard} loading={isConverting}>
            {$t('course.navItem.settings.convert_card_cta')}
          </Button>
        </div>
      </Dialog.Content>
    </Dialog.Root>
  {/if}

  <SettingsCard
    id="delete"
    title={$t('course.navItem.settings.delete')}
    description={$t('course.navItem.settings.delete_text')}
  >
    <Button
      variant="destructive"
      onclick={() => (openDeleteModal = true)}
      loading={isDeleting}
      disabled={isDeleting}
      class="w-fit!"
    >
      {$t('course.navItem.settings.delete')}
    </Button>
  </SettingsCard>
</div>
