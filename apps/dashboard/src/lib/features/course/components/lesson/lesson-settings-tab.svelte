<script lang="ts">
  import { lessonApi, courseApi } from '$features/course/api';
  import { InputField } from '@cio/ui/custom/input-field';
  import { Checkbox } from '@cio/ui/base/checkbox';
  import { Switch } from '@cio/ui/base/switch';
  import { Button } from '@cio/ui/base/button';
  import * as Dialog from '@cio/ui/base/dialog';
  import * as Field from '@cio/ui/base/field';
  import * as Select from '@cio/ui/base/select';
  import * as Tooltip from '@cio/ui/base/tooltip';
  import * as Alert from '@cio/ui/base/alert';
  import InfoIcon from '@lucide/svelte/icons/info';
  import LockIcon from '@lucide/svelte/icons/lock';
  import UnlockIcon from '@lucide/svelte/icons/lock-open';
  import TriangleAlertIcon from '@lucide/svelte/icons/triangle-alert';
  import { toast } from '@cio/ui/base/sonner';
  import { classroomio } from '$lib/utils/services/api';
  import { t } from '$lib/utils/functions/translations';
  import { goAndHighlight } from '$lib/routing/go-and-highlight';
  import { ROUTE_NAME, ROUTE_SECTIONS } from '$lib/routing/routes';
  import { getBrowserTimezone, instantToZonedWallClock, zonedWallClockToInstant } from '$lib/utils/functions/date';
  import { NumberField } from '@cio/ui/custom/number-field';
  import {
    DEFAULT_SESSION_DURATION_MINUTES,
    MAX_SESSION_DURATION_MINUTES,
    MIN_SESSION_DURATION_MINUTES
  } from '@cio/utils/functions/live-session';
  import { ZLessonRecordingUrl } from '@cio/utils/validation/lesson';
  import { slugifyTitle } from '@cio/utils/validation';
  import { getVideoDisplayTitle, type LessonVideo } from './video/video-card-utils';
  import { libraryAssetCache } from '$features/media/api/library-asset-cache.svelte';
  import ScheduleByCohort from '../schedule-by-cohort.svelte';

  interface Props {
    hasUnsavedSessionChanges?: boolean;
    videos?: LessonVideo[];
    onVideoWatchEnforcedChange?: (index: number, checked: boolean) => void;
  }

  let {
    hasUnsavedSessionChanges = $bindable(false),
    videos: blockVideos,
    onVideoWatchEnforcedChange = toggleLegacyVideoWatchEnforced
  }: Props = $props();

  type LessonCompletionPolicy = 'manual' | 'video_watch' | 'none';

  // ── Live session (Zoom link + scheduled time + timezone) ──────────────────
  const isLiveClass = $derived(courseApi.course?.type === 'LIVE_CLASS');
  const hasLiveSession = $derived(isLiveClass || Boolean(lessonApi.lesson?.lessonAt || lessonApi.lesson?.callUrl));
  const timezoneOptions = (() => {
    try {
      return (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') ?? [];
    } catch {
      return [];
    }
  })();

  let sessionCallUrl = $state('');
  let sessionWallClock = $state('');
  let sessionTimezone = $state(getBrowserTimezone());
  let sessionDurationMinutes = $state<number | null>(DEFAULT_SESSION_DURATION_MINUTES);
  let sessionRecordingUrl = $state('');
  let recordingUrlError = $state('');
  let sessionInitializedFor = $state<string | null>(null);
  let isSavingSession = $state(false);
  let confirmOpen = $state(false);

  $effect(() => {
    const lesson = lessonApi.lesson;
    if (!lesson || sessionInitializedFor === lesson.id) return;

    const tz = courseApi.course?.metadata?.sessionTimezone || getBrowserTimezone();
    sessionTimezone = tz;
    sessionCallUrl = lesson.callUrl ?? '';
    sessionWallClock = instantToZonedWallClock(lesson.lessonAt, tz);
    sessionDurationMinutes = lesson.sessionDurationMinutes ?? DEFAULT_SESSION_DURATION_MINUTES;
    sessionRecordingUrl = lesson.recordingUrl ?? '';
    recordingUrlError = '';
    sessionInitializedFor = lesson.id;
  });

  const hadPriorSession = $derived(Boolean(lessonApi.lesson?.lessonAt && lessonApi.lesson?.callUrl));

  function computeNewInstant(): string {
    return sessionWallClock ? zonedWallClockToInstant(sessionWallClock, sessionTimezone) : '';
  }

  function scheduleChanged(): boolean {
    const currentTz = courseApi.course?.metadata?.sessionTimezone || getBrowserTimezone();

    return (
      sessionCallUrl.trim() !== (lessonApi.lesson?.callUrl ?? '') ||
      sessionWallClock !== instantToZonedWallClock(lessonApi.lesson?.lessonAt, currentTz) ||
      sessionTimezone !== currentTz
    );
  }

  function sessionDetailsChanged(): boolean {
    const savedDuration = lessonApi.lesson?.sessionDurationMinutes ?? DEFAULT_SESSION_DURATION_MINUTES;

    return (
      (sessionDurationMinutes ?? DEFAULT_SESSION_DURATION_MINUTES) !== savedDuration ||
      sessionRecordingUrl.trim() !== (lessonApi.lesson?.recordingUrl ?? '')
    );
  }

  function sessionChanged(): boolean {
    return scheduleChanged() || sessionDetailsChanged();
  }

  function validateRecordingUrl(): boolean {
    const recordingUrl = sessionRecordingUrl.trim();
    recordingUrlError = '';
    if (!recordingUrl) return true;

    if (!ZLessonRecordingUrl.safeParse(recordingUrl).success) {
      recordingUrlError = t.get('course.navItem.lessons.session.recording_url_invalid');
      return false;
    }

    if (!sessionCallUrl.trim() || !computeNewInstant()) {
      recordingUrlError = t.get('course.navItem.lessons.session.recording_url_needs_session');
      return false;
    }

    return true;
  }

  async function persistSession() {
    const courseId = courseApi.course?.id;
    const lessonId = lessonApi.lesson?.id;
    if (!courseId || !lessonId) return;

    const savedDurationMinutes = lessonApi.lesson?.sessionDurationMinutes ?? null;
    const durationMinutes = sessionDurationMinutes ?? DEFAULT_SESSION_DURATION_MINUTES;
    const isDurationUnchanged = durationMinutes === (savedDurationMinutes ?? DEFAULT_SESSION_DURATION_MINUTES);
    const durationToSave = isDurationUnchanged ? savedDurationMinutes : durationMinutes;

    isSavingSession = true;
    try {
      await lessonApi.update(courseId, lessonId, {
        callUrl: sessionCallUrl.trim() || null,
        lessonAt: computeNewInstant() || null,
        sessionDurationMinutes: durationToSave,
        recordingUrl: sessionRecordingUrl.trim() || null
      });

      const currentTz = courseApi.course?.metadata?.sessionTimezone || '';
      if (sessionTimezone && sessionTimezone !== currentTz) {
        await courseApi.update(courseId, {
          metadata: { ...(courseApi.course?.metadata ?? {}), sessionTimezone }
        });
      }

      sessionInitializedFor = null; // re-sync baselines from refreshed lesson/course
    } finally {
      isSavingSession = false;
    }
  }

  async function notifySessionUpdate() {
    const courseId = courseApi.course?.id;
    const lessonId = lessonApi.lesson?.id;
    if (!courseId || !lessonId) return;

    try {
      await classroomio.course[':courseId'].lesson[':lessonId']['notify-session-update'].$post({
        param: { courseId, lessonId }
      });
      toast.success(t.get('course.navItem.lessons.session.notified'));
    } catch {
      toast.error(t.get('course.navItem.lessons.session.notify_failed'));
    }
  }

  async function handleSaveSession() {
    if (!sessionChanged() || !validateRecordingUrl()) return;

    if (hadPriorSession && scheduleChanged()) {
      confirmOpen = true;
      return;
    }

    await persistSession();
    toast.success(t.get('course.navItem.lessons.session.saved'));
  }

  async function confirmSaveAndNotify() {
    confirmOpen = false;
    await persistSession();
    await notifySessionUpdate();
  }

  $effect(() => {
    hasUnsavedSessionChanges = sessionChanged();
  });

  const isUnlocked = $derived(lessonApi.lesson?.isUnlocked ?? false);
  const isPublicCourse = $derived(courseApi.course?.type === 'PUBLIC');

  function handleUnlockedChange(checked: boolean) {
    lessonApi.updateLessonState('isUnlocked', checked);
  }

  const completionPolicy = $derived(lessonApi.lesson?.completionPolicy ?? 'manual');
  const courseCommentsEnabled = $derived(courseApi.course?.metadata?.commentsEnabled ?? true);
  const lessonCommentsEnabled = $derived(lessonApi.lesson?.commentsEnabled ?? true);
  const videoWatchThreshold = $derived(lessonApi.lesson?.videoWatchThreshold ?? 95);
  const videos = $derived(blockVideos ?? lessonApi.lesson?.videos ?? []);

  $effect(() => {
    for (const video of videos) {
      if (video.assetId) libraryAssetCache.ensureLoaded(video.assetId);
    }
  });

  const enforceableVideos = $derived(
    videos
      .map((video, index) => ({ video, index }))
      .filter(({ video }) => video.type === 'upload' && Boolean(video.assetId))
  );

  const showWatchVideosError = $derived(
    completionPolicy === 'video_watch' &&
      enforceableVideos.length > 0 &&
      !enforceableVideos.some(({ video }) => video.watchEnforced)
  );

  function policyTriggerLabel(policy: LessonCompletionPolicy): string {
    if (policy === 'video_watch') return t.get('course.navItem.lessons.completion_policy.video_watch_label');
    if (policy === 'none') return t.get('course.navItem.lessons.completion_policy.none_label');

    return t.get('course.navItem.lessons.completion_policy.manual_label');
  }

  function handleCompletionPolicyChange(value: string) {
    if (value !== 'manual' && value !== 'video_watch' && value !== 'none') return;

    lessonApi.updateLessonState('completionPolicy', value);
  }

  function toggleLegacyVideoWatchEnforced(index: number, checked: boolean) {
    const currentVideos = lessonApi.lesson?.videos;
    if (!currentVideos) return;

    const updatedVideos = currentVideos.map((video, videoIndex) =>
      videoIndex === index ? { ...video, watchEnforced: checked } : video
    );

    lessonApi.updateLessonState('videos', updatedVideos);
  }

  function isVideoWatchEnforced(video: LessonVideo): boolean {
    return Boolean(video.watchEnforced);
  }

  function handleLessonCommentsChange(checked: boolean) {
    if (!courseCommentsEnabled) return;

    lessonApi.updateLessonState('commentsEnabled', checked);
  }

  function goToCourseCommentsSettings() {
    const courseId = courseApi.course?.id;
    if (!courseId) return;

    goAndHighlight(ROUTE_NAME.COURSE_SETTINGS, ROUTE_SECTIONS[ROUTE_NAME.COURSE_SETTINGS].COURSE_COMMENTS, {
      id: courseId
    });
  }
</script>

<div class="p-4">
  <Field.Group class="w-full max-w-xl">
    <Field.Set>
      <Field.Legend>{$t('course.navItem.lessons.settings.access.title')}</Field.Legend>
      <Field.Description>{$t('course.navItem.lessons.settings.access.description')}</Field.Description>

      <Field.Field orientation="horizontal">
        <Switch
          id="lesson-unlocked"
          checked={isUnlocked}
          onCheckedChange={handleUnlockedChange}
          data-testid="lesson-lock-toggle"
        />
        <Field.Label for="lesson-unlocked" class="gap-1.5">
          {#if isUnlocked}
            <UnlockIcon size={14} />
            {$t('course.navItem.lessons.settings.access.released')}
          {:else}
            <LockIcon size={14} />
            {$t('course.navItem.lessons.settings.access.not_released')}
          {/if}
        </Field.Label>
      </Field.Field>

      {#if isPublicCourse}
        <Field.Field>
          <InputField
            label={$t('course.navItem.settings.slug.label')}
            helperMessage={$t('course.navItem.settings.slug.description')}
            value={lessonApi.lesson?.slug ?? ''}
            placeholder={slugifyTitle(lessonApi.lesson?.title ?? '')}
            onInput={(event) => lessonApi.updateLessonState('slug', event.currentTarget.value)}
            errorMessage={lessonApi.errors.slug}
            testId="lesson-settings-slug"
          />
        </Field.Field>
      {/if}
    </Field.Set>

    <Field.Separator />

    {#if isLiveClass}
      <Field.Set>
        <Field.Legend>{$t('course.navItem.lessons.session.heading')}</Field.Legend>
        <Field.Description>{$t('course.navItem.lessons.session.intro')}</Field.Description>

        <Field.Field>
          <InputField
            type="url"
            label={$t('course.navItem.lessons.session.link_label')}
            placeholder="https://zoom.us/j/..."
            value={sessionCallUrl}
            onInput={(e) => (sessionCallUrl = e.currentTarget.value)}
          />
        </Field.Field>

        <div class="flex flex-col gap-3 sm:flex-row sm:items-start">
          <Field.Field class="sm:flex-1">
            <Field.Label for="session-datetime">{$t('course.navItem.lessons.session.datetime_label')}</Field.Label>
            <input
              id="session-datetime"
              type="datetime-local"
              class="ui:border-input ui:bg-background ui:text-foreground flex h-9 w-full rounded-md border px-3 py-1 text-sm shadow-xs outline-none"
              value={sessionWallClock}
              oninput={(e) => (sessionWallClock = (e.currentTarget as HTMLInputElement).value)}
            />
          </Field.Field>

          <Field.Field class="sm:flex-1">
            <Field.Label for="session-timezone">{$t('course.navItem.lessons.session.timezone_label')}</Field.Label>
            <select
              id="session-timezone"
              class="ui:border-input ui:bg-background ui:text-foreground flex h-9 w-full rounded-md border px-3 py-1 text-sm shadow-xs outline-none"
              value={sessionTimezone}
              onchange={(e) => (sessionTimezone = (e.currentTarget as HTMLSelectElement).value)}
            >
              {#each timezoneOptions as tz (tz)}
                <option value={tz}>{tz}</option>
              {/each}
            </select>
            <Field.Description>{$t('course.navItem.lessons.session.timezone_helper')}</Field.Description>
          </Field.Field>
        </div>

        <Field.Field>
          <NumberField
            integer
            min={MIN_SESSION_DURATION_MINUTES}
            max={MAX_SESSION_DURATION_MINUTES}
            label={$t('course.navItem.lessons.session.duration_label')}
            helperMessage={$t('course.navItem.lessons.session.duration_helper')}
            bind:value={sessionDurationMinutes}
            testId="lesson-session-duration"
          />
        </Field.Field>

        <Field.Field>
          <InputField
            type="url"
            label={$t('course.navItem.lessons.session.recording_url_label')}
            helperMessage={$t('course.navItem.lessons.session.recording_url_helper')}
            placeholder="https://zoom.us/rec/share/..."
            value={sessionRecordingUrl}
            errorMessage={recordingUrlError}
            onInput={(e) => (sessionRecordingUrl = e.currentTarget.value)}
            testId="lesson-session-recording-url"
          />
        </Field.Field>

        <div>
          <Button size="sm" onclick={handleSaveSession} loading={isSavingSession}>
            {$t('course.navItem.lessons.session.save')}
          </Button>
        </div>
      </Field.Set>

      <Field.Separator />
    {/if}

    <ScheduleByCohort
      itemType="lesson"
      itemId={lessonApi.lesson?.id ?? ''}
      isLiveSession={hasLiveSession}
      withSeparator
    />

    <Field.Set>
      <Field.Legend>{$t('course.navItem.lessons.settings.progression.heading')}</Field.Legend>
      <Field.Description>{$t('course.navItem.lessons.settings.progression.intro')}</Field.Description>
      <Field.Description class="ui:text-muted-foreground">
        {$t('course.navItem.lessons.settings.progression.students_only_note')}
      </Field.Description>

      <Field.Group>
        <Field.Field>
          <div class="flex items-center gap-1.5">
            <Field.Label for="lesson-completion-policy">
              {$t('course.navItem.lessons.completion_policy.label')}
            </Field.Label>
            <Tooltip.Provider ignoreNonKeyboardFocus>
              <Tooltip.Root>
                <Tooltip.Trigger aria-label={$t('course.navItem.lessons.settings.progression.option_guide_heading')}>
                  <InfoIcon size={14} class="ui:text-muted-foreground" />
                </Tooltip.Trigger>
                <Tooltip.Content side="right" class="max-w-xs">
                  <ul class="list-disc space-y-1 pl-4 text-xs">
                    <li>
                      <span class="font-medium">{$t('course.navItem.lessons.completion_policy.manual_label')}:</span>
                      {$t('course.navItem.lessons.completion_policy.manual_description')}
                    </li>
                    <li>
                      <span class="font-medium"
                        >{$t('course.navItem.lessons.completion_policy.video_watch_label')}:</span
                      >
                      {$t('course.navItem.lessons.completion_policy.video_watch_description')}
                    </li>
                    <li>
                      <span class="font-medium">{$t('course.navItem.lessons.completion_policy.none_label')}:</span>
                      {$t('course.navItem.lessons.completion_policy.none_description')}
                    </li>
                  </ul>
                </Tooltip.Content>
              </Tooltip.Root>
            </Tooltip.Provider>
          </div>
          <Select.Root type="single" value={completionPolicy} onValueChange={handleCompletionPolicyChange}>
            <Select.Trigger id="lesson-completion-policy" class="w-full max-w-xs">
              {policyTriggerLabel(completionPolicy)}
            </Select.Trigger>
            <Select.Content class="max-w-sm">
              <Select.Item value="manual" data-testid="lesson-completion-manual">
                <div class="flex flex-col items-start gap-0.5">
                  <span>{$t('course.navItem.lessons.completion_policy.manual_label')}</span>
                  <span class="ui:text-muted-foreground text-xs">
                    {$t('course.navItem.lessons.completion_policy.manual_description')}
                  </span>
                </div>
              </Select.Item>
              <Select.Item value="video_watch">
                <div class="flex flex-col items-start gap-0.5">
                  <span>{$t('course.navItem.lessons.completion_policy.video_watch_label')}</span>
                  <span class="ui:text-muted-foreground text-xs">
                    {$t('course.navItem.lessons.completion_policy.video_watch_description')}
                  </span>
                </div>
              </Select.Item>
              <Select.Item value="none" data-testid="lesson-completion-none">
                <div class="flex flex-col items-start gap-0.5">
                  <span>{$t('course.navItem.lessons.completion_policy.none_label')}</span>
                  <span class="ui:text-muted-foreground text-xs">
                    {$t('course.navItem.lessons.completion_policy.none_description')}
                  </span>
                </div>
              </Select.Item>
            </Select.Content>
          </Select.Root>
        </Field.Field>

        {#if completionPolicy === 'video_watch'}
          <Field.Field>
            <NumberField
              integer
              min={1}
              max={100}
              label={$t('course.navItem.lessons.completion_policy.watch_threshold')}
              value={videoWatchThreshold}
              onValueChange={(next) => lessonApi.updateLessonState('videoWatchThreshold', next ?? 95)}
            />
          </Field.Field>

          <Field.Field>
            <Field.Label>{$t('course.navItem.lessons.settings.progression.watch_videos_heading')}</Field.Label>
            <Field.Description
              >{$t('course.navItem.lessons.settings.progression.watch_videos_helper')}</Field.Description
            >

            {#if enforceableVideos.length === 0}
              <Alert.Root variant="warning">
                <TriangleAlertIcon />
                <Alert.Title>
                  {$t('course.navItem.lessons.settings.progression.watch_videos_no_uploads_title')}
                </Alert.Title>
                <Alert.Description>
                  <p>
                    {$t('course.navItem.lessons.settings.progression.watch_videos_empty')}
                    <a
                      href="https://classroomio.com/help/create-and-deliver/course-progression"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="ui:text-primary underline"
                    >
                      {$t('course.navItem.lessons.settings.progression.watch_videos_learn_more')}
                    </a>
                  </p>
                </Alert.Description>
              </Alert.Root>
            {:else}
              <Field.Group class="gap-3">
                {#each enforceableVideos as { video, index } (video.assetId ?? index)}
                  <Field.Field orientation="horizontal">
                    <Checkbox
                      id={`watch-enforced-${video.assetId}`}
                      checked={isVideoWatchEnforced(video)}
                      onCheckedChange={(checked) => onVideoWatchEnforcedChange(index, checked === true)}
                    />
                    <Field.Label for={`watch-enforced-${video.assetId}`} class="font-normal">
                      {getVideoDisplayTitle(video, index)}
                    </Field.Label>
                  </Field.Field>
                {/each}
              </Field.Group>

              {#if showWatchVideosError}
                <Field.Error>{$t('course.navItem.lessons.settings.progression.watch_videos_required')}</Field.Error>
              {/if}
            {/if}
          </Field.Field>
        {/if}
      </Field.Group>
    </Field.Set>

    <Field.Separator />

    <Field.Set>
      <Field.Legend>{$t('course.navItem.lessons.settings.comments.title')}</Field.Legend>
      <Field.Description>{$t('course.navItem.lessons.settings.comments.description')}</Field.Description>

      <Field.Field orientation="horizontal">
        <Switch
          id="lesson-comments"
          checked={courseCommentsEnabled && lessonCommentsEnabled}
          disabled={!courseCommentsEnabled}
          onCheckedChange={handleLessonCommentsChange}
        />
        <Field.Label for="lesson-comments">
          {courseCommentsEnabled && lessonCommentsEnabled
            ? $t('course.navItem.lessons.settings.comments.enabled')
            : $t('course.navItem.lessons.settings.comments.disabled')}
        </Field.Label>
      </Field.Field>

      {#if !courseCommentsEnabled}
        <Field.Description>
          {$t('course.navItem.lessons.settings.comments.disabled_by_course')}
          <Button variant="link" class="h-auto p-0" onclick={goToCourseCommentsSettings}>
            {$t('course.navItem.lessons.settings.comments.change_course_setting')}
          </Button>
        </Field.Description>
      {/if}
    </Field.Set>
  </Field.Group>
</div>

<Dialog.Root bind:open={confirmOpen}>
  <Dialog.Content>
    <Dialog.Header>
      <Dialog.Title>{$t('course.navItem.lessons.session.confirm_title')}</Dialog.Title>
      <Dialog.Description>{$t('course.navItem.lessons.session.confirm_body')}</Dialog.Description>
    </Dialog.Header>
    <Dialog.Footer>
      <Button variant="outline" onclick={() => (confirmOpen = false)} disabled={isSavingSession}>
        {$t('course.navItem.lessons.session.confirm_cancel')}
      </Button>
      <Button onclick={confirmSaveAndNotify} loading={isSavingSession}>
        {$t('course.navItem.lessons.session.confirm_save')}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
