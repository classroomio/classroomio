import { CheckCircleIcon } from 'phosphor-react-native/src/icons/CheckCircle';
import { ScrollIcon } from 'phosphor-react-native/src/icons/Scroll';
import { SparkleIcon } from 'phosphor-react-native/src/icons/Sparkle';
import { ContentType } from '@cio/utils/constants/content';
import { offlineMediaKey } from '@cio/utils/functions/offline-media';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useEventListener } from 'expo';
import type { VideoPlayer } from 'expo-video';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { SheetRef } from '@/feature/common/components/bottom-sheet';
import { Icon } from '@/feature/common/components/icon';
import { OfflineNotice } from '@/feature/common/components/offline-notice';
import { Progress } from '@/feature/common/components/progress';
import { ScreenScrollView, ScreenSection, ScreenSectionHeader } from '@/feature/common/components/screen';
import { Button, ButtonIcon, ButtonText } from '@/feature/common/components/button';
import { Text } from '@/feature/common/components/text';
import { GUTTER, SPACING } from '@/feature/common/constants/layout';
import { errorMessage } from '@/feature/common/helpers/error-message';
import { successHaptic } from '@/feature/common/helpers/haptics';
import { useIsOffline } from '@/feature/common/helpers/network-status';
import { lessonKindLabel, lockReasonOf } from '@/feature/course/helpers/content-copy';
import { isAccessible } from '@/feature/course/helpers/course-content';
import { courseCatalog } from '@/feature/course/translations/catalog';
import type { CourseContentItem } from '@/feature/course/types/course-detail';
import { LessonDownloadHeaderButton } from '@/feature/downloads/components/download-header-button';
import { useOfflineLesson, useOfflineLessonHtml } from '@/feature/downloads/helpers/use-offline-lesson';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { useCompleteLessonMutation } from '@/feature/lesson/api/lesson';
import { LessonContent } from '@/feature/lesson/components/lesson-content';
import { LessonDocuments } from '@/feature/lesson/components/lesson-documents';
import {
  LessonCompleteMoment,
  type LessonCompleteMomentProps
} from '@/feature/lesson/components/lesson-complete-moment';
import { LessonBottomBar } from '@/feature/lesson/components/lesson-bottom-bar';
import { LessonHeaderTitle } from '@/feature/lesson/components/lesson-header-title';
import { LessonPager, LessonSwipeExclusion } from '@/feature/lesson/components/lesson-pager';
import { LessonSectionList } from '@/feature/lesson/components/lesson-section-list';
import { LessonSlides } from '@/feature/lesson/components/lesson-slides';
import {
  LessonError,
  LessonLocked,
  LessonNeedsConnection,
  LessonSkeleton
} from '@/feature/lesson/components/lesson-state';
import { LessonVideo } from '@/feature/lesson/components/lesson-video';
import { LiveSessionCard } from '@/feature/lesson/components/live-session-card';
import { TranscriptSheet } from '@/feature/lesson/components/transcript-sheet';
import { TutorSheet } from '@/feature/lesson/components/tutor-sheet';
import { languageName } from '@/feature/lesson/helpers/lesson-locale';
import { openNeighbor, replaceAnimationOf, type LessonDirection } from '@/feature/lesson/helpers/open-neighbor';
import { useLessonPlayer } from '@/feature/lesson/helpers/use-lesson-player';
import { lessonCatalog } from '@/feature/lesson/translations/catalog';
import { isNetworkError } from '@/feature/offline/helpers/network-error';
import { useCompletionPending } from '@/feature/offline/helpers/sync-queue';
import { useQueueLessonCompletion } from '@/feature/offline/helpers/use-offline-progress';
import { showToast } from '@/feature/toast/helpers/toast-store';
import { useActiveOrg } from '@/feature/org/helpers/use-active-org';

/** Minimum time on a lesson before reaching its end marks it complete. */
const MIN_DWELL_MS = 8000;

export default function LessonScreen() {
  const { courseId, lessonId, from } = useLocalSearchParams<{ courseId: string; lessonId: string; from?: string }>();
  const t = useTranslations(lessonCatalog);
  const courseT = useTranslations(courseCatalog);
  const view = useLessonPlayer(courseId, lessonId);
  const completion = useCompleteLessonMutation(courseId, lessonId);
  const [player, setPlayer] = useState<VideoPlayer | null>(null);
  const transcriptSheet = useRef<SheetRef>(null);
  const tutorSheet = useRef<SheetRef>(null);
  const [moment, setMoment] = useState<
    Omit<LessonCompleteMomentProps, 'onFinish'> & { advance: (() => void) | null }
  >();
  const [reachedEnd, setReachedEnd] = useState(false);
  const [videoPlayers, setVideoPlayers] = useState<Record<number, VideoPlayer>>({});
  const [endedVideos, setEndedVideos] = useState<ReadonlySet<number>>(new Set());
  const [dwelled, setDwelled] = useState(false);
  const autoCompleted = useRef(false);
  const lesson = view.lesson.data;
  const title = lesson?.title ?? view.item?.title ?? t('lessonFallbackTitle');
  const offline = useIsOffline();
  const { role } = useActiveOrg();
  const local = useOfflineLesson(courseId, lessonId);
  const content = useOfflineLessonHtml(lessonId, view.body?.html ?? null, local.files);
  const completionPending = useCompletionPending(lessonId);
  const queueCompletion = useQueueLessonCompletion({
    courseId,
    lessonId,
    lessonTitle: title,
    courseTitle: view.course.data?.title
  });

  useEffect(() => {
    const timer = setTimeout(() => setDwelled(true), MIN_DWELL_MS);

    return () => clearTimeout(timer);
  }, []);

  const nativeVideoIndexes = view.videos.flatMap(({ source }, index) => (source.kind === 'embed' ? [] : [index]));
  const videosEnded = nativeVideoIndexes.every((index) => endedVideos.has(index));
  const alreadyComplete = Boolean(view.item?.isComplete || lesson?.watchProgress?.isComplete || completionPending);
  const finished = reachedEnd && dwelled && videosEnded;
  const shouldAutoComplete =
    role === 'student' &&
    lesson?.completionPolicy === 'manual' &&
    !alreadyComplete &&
    finished &&
    !completion.isPending;

  const header = (
    <Stack.Screen
      options={{
        animationTypeForReplace: replaceAnimationOf(from),
        headerTitle: () => <LessonHeaderTitle position={view.position} title={view.course.data?.title ?? title} />,
        headerRight: lesson ? () => <LessonDownloadHeaderButton courseId={courseId} lessonId={lessonId} /> : undefined
      }}
    />
  );

  if (view.locked) {
    return (
      <>
        {header}
        <ScreenScrollView>
          <LessonLocked reason={view.lockReason} />
        </ScreenScrollView>
      </>
    );
  }

  if (view.lesson.isPending && offline) {
    return (
      <>
        {header}
        <ScreenScrollView>
          <LessonNeedsConnection onRetry={() => view.lesson.refetch()} />
        </ScreenScrollView>
      </>
    );
  }

  if (view.lesson.isPending || !local.ready) {
    return (
      <>
        {header}
        <ScreenScrollView scrollEnabled={false}>
          <LessonSkeleton />
        </ScreenScrollView>
      </>
    );
  }

  if (!lesson) {
    return (
      <>
        {header}
        <ScreenScrollView>
          <LessonError message={errorMessage(view.lesson.error)} onRetry={() => view.lesson.refetch()} />
        </ScreenScrollView>
      </>
    );
  }

  const complete = Boolean(view.item?.isComplete || lesson.watchProgress?.isComplete || completionPending);
  const items = view.outline?.items ?? [];
  const lessonItems = (view.outline?.items ?? []).filter((item) => item.type !== ContentType.Exercise);
  const lessonIndex = lessonItems.findIndex((item) => item.id === lessonId);
  const lessonPosition =
    lessonIndex >= 0 ? t('lessonOfTotal', { position: lessonIndex + 1, total: lessonItems.length }) : null;
  const meta = [view.item ? lessonKindLabel(view.item, courseT) : null, languageName(view.body?.locale ?? null)]
    .filter(Boolean)
    .join(' · ');
  const primaryVideo = view.videos[0];

  const openItem = (target: CourseContentItem, direction: LessonDirection) => openNeighbor(courseId, target, direction);
  const next = view.next;

  const completeOnDevice = async () => {
    try {
      await queueCompletion();
    } catch (error) {
      showToast({ tone: 'danger', title: t('progressNotSaved'), description: errorMessage(error) });
      return;
    }

    setMoment({
      description: t('savedOnDeviceDescription'),
      advance: next && isAccessible(next) ? () => openItem(next, 'next') : null
    });
  };

  const setComplete = (isComplete: boolean, auto = false) => {
    if (isComplete && offline) {
      void completeOnDevice();
      return;
    }

    completion.mutate(isComplete, {
      onSuccess: () => {
        if (!isComplete) return;

        if (auto) {
          successHaptic();
          return;
        }

        setMoment({
          description: next ? t('nextItem', { title: next.title }) : null,
          advance: next ? () => openItem(next, 'next') : null
        });
      },
      onError: (error) => {
        if (isComplete && isNetworkError(error)) {
          void completeOnDevice();
          return;
        }

        showToast({ tone: 'danger', title: t('progressNotSaved'), description: errorMessage(error) });
      }
    });
  };

  const openTutor = () =>
    offline
      ? showToast({
          tone: 'info',
          title: t('tutorNeedsConnectionTitle'),
          description: t('tutorNeedsConnectionDescription')
        })
      : tutorSheet.current?.present();

  return (
    <>
      {header}
      <LessonPager
        previous={view.previous}
        next={next}
        onNavigate={openItem}
        onRefresh={() => view.lesson.refetch()}
        onReachEnd={() => setReachedEnd(true)}
        footer={
          <LessonBottomBar
            policy={lesson.completionPolicy}
            complete={complete}
            threshold={lesson.videoWatchThreshold}
            watchedPercent={lesson.watchProgress?.watchedPercent ?? null}
            next={next}
            nextLockReason={next && !isAccessible(next) ? lockReasonOf(next, items, courseT) : null}
            syncPending={completionPending && !view.item?.isComplete}
            onNext={(target) => openItem(target, 'next')}
          />
        }
      >
        {view.videos.length > 0 ? (
          <View style={styles.media}>
            {view.videos.map(({ source, video }, index) => (
              <LessonSwipeExclusion key={`${source.kind}-${index}`}>
                <LessonVideo
                  source={source}
                  courseId={courseId}
                  lessonId={lessonId}
                  lessonTitle={title}
                  courseTitle={view.course.data?.title}
                  localUri={
                    local.files.get(
                      source.kind === 'hls'
                        ? offlineMediaKey({ assetId: source.assetId, link: video.link })
                        : offlineMediaKey(video)
                    )?.uri ?? null
                  }
                  offline={offline}
                  watchProgress={lesson.watchProgress}
                  segments={index === 0 ? view.transcript?.segments : undefined}
                  onPlayerChange={(next) => {
                    if (index === 0) setPlayer(next);
                    setVideoPlayers((current) => {
                      const { [index]: _previous, ...rest } = current;

                      return next ? { ...rest, [index]: next } : rest;
                    });
                  }}
                />
              </LessonSwipeExclusion>
            ))}
          </View>
        ) : null}

        {view.outline && view.outline.items.length > 0 ? (
          <View style={styles.progress}>
            <Text variant="caption" tone="muted">
              {courseT('completedOfTotal', { completed: view.outline.completed, total: view.outline.items.length })}
            </Text>
            <Progress value={view.outline.percent} />
          </View>
        ) : null}

        <LiveSessionCard
          callUrl={lesson.callUrl}
          lessonAt={lesson.lessonAt}
          sessionDurationMinutes={lesson.sessionDurationMinutes}
          recordingUrl={lesson.recordingUrl}
          offline={offline}
        />

        {Object.entries(videoPlayers).map(([index, videoPlayer]) => (
          <PlayToEndListener
            key={index}
            player={videoPlayer}
            onEnd={() => setEndedVideos((current) => new Set(current).add(Number(index)))}
          />
        ))}
        {shouldAutoComplete ? (
          <AutoComplete
            onComplete={() => {
              if (autoCompleted.current) return;

              autoCompleted.current = true;
              setComplete(true, true);
            }}
          />
        ) : null}

        <View style={styles.heading}>
          {lessonPosition || local.downloaded ? (
            <View style={styles.eyebrow}>
              {lessonPosition ? (
                <Text variant="captionStrong" tone="primary">
                  {lessonPosition}
                </Text>
              ) : null}
              {local.downloaded ? (
                <View style={styles.offlineReady}>
                  <Icon icon={CheckCircleIcon} size={14} tone="success" />
                  <Text variant="caption" tone="success">
                    {t('offlineReady')}
                  </Text>
                </View>
              ) : null}
            </View>
          ) : null}
          <Text variant="title" accessibilityRole="header">
            {title}
          </Text>
          {meta ? (
            <Text variant="caption" tone="muted">
              {meta}
            </Text>
          ) : null}
          {view.transcript || view.tutor.enabled ? (
            <View style={styles.actions}>
              {view.transcript ? (
                <Button
                  size="sm"
                  variant="secondary"
                  accessibilityHint={
                    player && primaryVideo?.source.kind !== 'embed'
                      ? t('transcriptTapToPlay')
                      : t('transcriptReadAlong')
                  }
                  onPress={() => transcriptSheet.current?.present()}
                >
                  <ButtonIcon icon={ScrollIcon} />
                  <ButtonText>{t('transcript')}</ButtonText>
                </Button>
              ) : null}
              {view.tutor.enabled ? (
                <Button
                  size="sm"
                  variant="secondary"
                  accessibilityHint={
                    offline
                      ? t('needsConnection')
                      : view.tutor.allowance
                        ? t('tutorQuestionsLeft', {
                            remaining: view.tutor.allowance.remaining,
                            count: view.tutor.allowance.cap
                          })
                        : t('tutorAboutLesson')
                  }
                  onPress={openTutor}
                >
                  <ButtonIcon icon={SparkleIcon} />
                  <ButtonText>{t('askTutor')}</ButtonText>
                </Button>
              ) : null}
            </View>
          ) : null}
        </View>

        {view.body && content.html ? <LessonContent html={content.html} lang={view.body.locale} /> : null}

        {view.slides.length > 0 ? (
          <ScreenSection>
            <ScreenSectionHeader title={t('slides')} />
            {offline ? (
              <OfflineNotice title={t('slidesNeedConnection')} description={t('slidesNeedConnectionDescription')} />
            ) : (
              <LessonSwipeExclusion>
                <LessonSlides decks={view.slides} />
              </LessonSwipeExclusion>
            )}
          </ScreenSection>
        ) : null}

        {lesson.documents && lesson.documents.length > 0 ? (
          <ScreenSection>
            <ScreenSectionHeader title={t('documents')} />
            <LessonDocuments documents={lesson.documents} localFiles={local.files} />
          </ScreenSection>
        ) : null}

        {view.section ? (
          <LessonSectionList
            title={view.section.title}
            items={view.section.items}
            allItems={items}
            currentId={lessonId}
            onOpen={(target) => {
              const targetIndex = items.findIndex((entry) => entry.id === target.id);
              const currentIndex = items.findIndex((entry) => entry.id === lessonId);
              openItem(target, targetIndex < currentIndex ? 'previous' : 'next');
            }}
          />
        ) : null}
      </LessonPager>

      {view.transcript ? (
        <TranscriptSheet
          ref={transcriptSheet}
          segments={view.transcript.segments}
          player={primaryVideo?.source.kind === 'embed' ? null : player}
        />
      ) : null}

      {view.tutor.enabled ? (
        <TutorSheet
          ref={tutorSheet}
          courseId={courseId}
          lessonId={lessonId}
          lessonTitle={title}
          allowance={view.tutor.allowance}
          unavailable={view.tutor.unavailable}
          onOpenTranscript={view.transcript ? () => transcriptSheet.current?.present() : undefined}
        />
      ) : null}

      {moment ? (
        <LessonCompleteMoment
          description={moment.description}
          onFinish={() => (moment.advance ? moment.advance() : setMoment(undefined))}
        />
      ) : null}
    </>
  );
}

function PlayToEndListener({ player, onEnd }: { player: VideoPlayer; onEnd: () => void }) {
  useEventListener(player, 'playToEnd', onEnd);

  return null;
}

function AutoComplete({ onComplete }: { onComplete: () => void }) {
  const complete = useEffectEvent(onComplete);

  useEffect(() => {
    complete();
  }, []);

  return null;
}

const styles = StyleSheet.create({
  media: { marginHorizontal: -GUTTER, marginTop: -SPACING.xs, gap: SPACING.md },
  heading: { gap: SPACING.xxs },
  eyebrow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: SPACING.sm },
  offlineReady: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xxs },
  progress: { gap: SPACING.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs, marginTop: SPACING.sm }
});
