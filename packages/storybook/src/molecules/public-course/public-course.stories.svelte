<script module lang="ts">
  import { defineMeta } from '@storybook/addon-svelte-csf';
  import { PublicCourse } from '@cio/ui';
  import type { PublicCourseSidebarItem } from '@cio/ui/custom/public-course';
  import { FIELDS } from './fields';
  import { Button } from '@cio/ui/base/button';
  import { QUESTION_LABELS } from '../exercise-question/question-labels';
  import {
    CALLOUT_FIXTURE,
    COURSE_TITLE_FIXTURE,
    EXERCISE_FIXTURE,
    LESSON_FIXTURE,
    LESSON_LOCKED_FIXTURE,
    LONG_SIDEBAR_FIXTURE,
    ORG_FIXTURE,
    SIDEBAR_FIXTURE
  } from './fixtures';

  const { Story } = defineMeta({
    title: 'Molecules/PublicCourse',
    component: PublicCourse.PublicCourseShell,
    parameters: {
      layout: 'fullscreen',
      controls: { include: FIELDS }
    },
    argTypes: { onItemClick: { control: false }, onPrev: { control: false }, onNext: { control: false } },
    tags: ['autodocs']
  });

  const flatItems = SIDEBAR_FIXTURE.flatMap((section) => section.items);

  const COPY_PAGE_LABELS = {
    copy: 'Copy Page',
    copied: 'Copied',
    viewAsMarkdown: 'View as Markdown',
    openInChatGPT: 'Open in ChatGPT',
    openInClaude: 'Open in Claude',
    moreActions: 'More copy page actions'
  };

  const RAIL_LABELS = {
    copyAsMarkdown: 'Copy as Markdown',
    copied: 'Copied',
    share: 'Share on social media',
    facebook: 'Facebook',
    linkedin: 'LinkedIn',
    x: 'X',
    instagram: 'Instagram',
    openInChat: 'Open in chat',
    openInChatGPT: 'Open in ChatGPT',
    openInClaude: 'Open in Claude'
  };

  const DEMO_MARKDOWN_URL = '/course/ai-for-builders/lesson/hallucination-and-limitations.md';
  const DEMO_PAGE_URL = 'https://example.com/course/ai-for-builders/lesson/hallucination-and-limitations';
  const DEMO_CHATGPT_URL = 'https://chatgpt.com/?prompt=demo';
  const DEMO_CLAUDE_URL = 'https://claude.ai/new?q=demo';
</script>

<Story name="Lesson · desktop + mobile frames">
  {#snippet template()}
    {@const activeSlug = 'hallucination-and-limitations'}
    {@const activeIndex = flatItems.findIndex((item) => item.slug === activeSlug)}
    {@const activeItem = flatItems[activeIndex] ?? null}
    <PublicCourse.PublicCourseShell
      sections={SIDEBAR_FIXTURE}
      courseTitle={COURSE_TITLE_FIXTURE}
      org={ORG_FIXTURE}
      {activeSlug}
      {activeItem}
      activeFlatIndex={activeIndex}
      totalItems={flatItems.length}
      hasPrev={activeIndex > 0}
      hasNext={activeIndex >= 0 && activeIndex < flatItems.length - 1}
      onItemClick={(item: PublicCourseSidebarItem) => console.log('navigate', item.slug)}
      onPrev={() => console.log('prev')}
      onNext={() => console.log('next')}
    >
      <PublicCourse.PublicLessonView lesson={LESSON_FIXTURE} videoCaptionsLabel="Captions" callout={CALLOUT_FIXTURE} />
    </PublicCourse.PublicCourseShell>
  {/snippet}
</Story>

<Story name="Lesson · locked fallback (callout replaces body)">
  {#snippet template()}
    <PublicCourse.PublicCourseShell
      sections={SIDEBAR_FIXTURE}
      courseTitle={COURSE_TITLE_FIXTURE}
      org={ORG_FIXTURE}
      activeSlug="building-agents"
      activeItem={{
        kind: 'lesson',
        id: 'lesson-agents',
        slug: 'building-agents',
        title: 'Building agents',
        isUnlocked: false
      }}
      activeFlatIndex={flatItems.length - 1}
      totalItems={flatItems.length}
      hasPrev
      hasNext={false}
    >
      <PublicCourse.PublicLessonView
        lesson={LESSON_LOCKED_FIXTURE}
        videoCaptionsLabel="Captions"
        callout={CALLOUT_FIXTURE}
      />
    </PublicCourse.PublicCourseShell>
  {/snippet}
</Story>

<Story name="Lesson · Copy Page split button">
  {#snippet template()}
    {@const activeSlug = 'hallucination-and-limitations'}
    {@const activeIndex = flatItems.findIndex((item) => item.slug === activeSlug)}
    {@const activeItem = flatItems[activeIndex] ?? null}
    <PublicCourse.PublicCourseShell
      sections={SIDEBAR_FIXTURE}
      courseTitle={COURSE_TITLE_FIXTURE}
      org={ORG_FIXTURE}
      {activeSlug}
      {activeItem}
      activeFlatIndex={activeIndex}
      totalItems={flatItems.length}
      hasPrev={activeIndex > 0}
      hasNext={activeIndex >= 0 && activeIndex < flatItems.length - 1}
    >
      <PublicCourse.PublicLessonView lesson={LESSON_FIXTURE} videoCaptionsLabel="Captions" callout={CALLOUT_FIXTURE}>
        {#snippet titleActions()}
          <div class="ui:flex ui:shrink-0 ui:items-center ui:gap-2">
            <PublicCourse.CopyPageButton
              markdownUrl={DEMO_MARKDOWN_URL}
              chatgptUrl={DEMO_CHATGPT_URL}
              claudeUrl={DEMO_CLAUDE_URL}
              labels={COPY_PAGE_LABELS}
            />
            <PublicCourse.ShareButton pageUrl={DEMO_PAGE_URL} pageTitle={LESSON_FIXTURE.title} labels={RAIL_LABELS} />
          </div>
        {/snippet}
        {#snippet outlineActions()}
          <PublicCourse.OutlineRailActions
            pageUrl={DEMO_PAGE_URL}
            pageTitle={LESSON_FIXTURE.title}
            markdownUrl={DEMO_MARKDOWN_URL}
            chatgptUrl={DEMO_CHATGPT_URL}
            claudeUrl={DEMO_CLAUDE_URL}
            labels={RAIL_LABELS}
          />
        {/snippet}
      </PublicCourse.PublicLessonView>
    </PublicCourse.PublicCourseShell>
  {/snippet}
</Story>

<Story name="Lesson · outline rail actions">
  {#snippet template()}
    {@const activeSlug = 'hallucination-and-limitations'}
    {@const activeIndex = flatItems.findIndex((item) => item.slug === activeSlug)}
    {@const activeItem = flatItems[activeIndex] ?? null}
    <PublicCourse.PublicCourseShell
      sections={SIDEBAR_FIXTURE}
      courseTitle={COURSE_TITLE_FIXTURE}
      org={ORG_FIXTURE}
      {activeSlug}
      {activeItem}
      activeFlatIndex={activeIndex}
      totalItems={flatItems.length}
      hasPrev={activeIndex > 0}
      hasNext={activeIndex >= 0 && activeIndex < flatItems.length - 1}
    >
      <PublicCourse.PublicLessonView lesson={LESSON_FIXTURE} videoCaptionsLabel="Captions" callout={CALLOUT_FIXTURE}>
        {#snippet outlineActions()}
          <PublicCourse.OutlineRailActions
            pageUrl={DEMO_PAGE_URL}
            pageTitle={LESSON_FIXTURE.title}
            markdownUrl={DEMO_MARKDOWN_URL}
            chatgptUrl={DEMO_CHATGPT_URL}
            claudeUrl={DEMO_CLAUDE_URL}
            labels={RAIL_LABELS}
          />
        {/snippet}
      </PublicCourse.PublicLessonView>
    </PublicCourse.PublicCourseShell>
  {/snippet}
</Story>

<Story name="Lesson · host-rendered content (blocks)">
  {#snippet template()}
    {@const activeSlug = 'hallucination-and-limitations'}
    {@const activeIndex = flatItems.findIndex((item) => item.slug === activeSlug)}
    {@const activeItem = flatItems[activeIndex] ?? null}
    <PublicCourse.PublicCourseShell
      sections={SIDEBAR_FIXTURE}
      courseTitle={COURSE_TITLE_FIXTURE}
      org={ORG_FIXTURE}
      {activeSlug}
      {activeItem}
      activeFlatIndex={activeIndex}
      totalItems={flatItems.length}
      hasPrev={activeIndex > 0}
      hasNext={activeIndex >= 0 && activeIndex < flatItems.length - 1}
    >
      <PublicCourse.PublicLessonView lesson={LESSON_FIXTURE} videoCaptionsLabel="Captions" callout={CALLOUT_FIXTURE}>
        {#snippet content()}
          <div class="flex flex-col gap-6">
            <div class="rounded-lg border p-4 text-sm">The host app renders the lesson blocks here.</div>
            <div class="rounded-lg border p-4 text-sm">Each block keeps its own view component.</div>
          </div>
        {/snippet}
      </PublicCourse.PublicLessonView>
    </PublicCourse.PublicCourseShell>
  {/snippet}
</Story>

<Story name="Lesson · outline rail share only">
  {#snippet template()}
    <div class="ui:w-56 ui:border-l ui:border-border ui:px-4 ui:py-8">
      <PublicCourse.OutlineRailActions pageUrl={DEMO_PAGE_URL} pageTitle={LESSON_FIXTURE.title} labels={RAIL_LABELS} />
    </div>
  {/snippet}
</Story>

<Story name="Exercise · client-graded quiz">
  {#snippet template()}
    {@const activeSlug = 'foundations-quiz'}
    {@const activeIndex = flatItems.findIndex((item) => item.slug === activeSlug)}
    <PublicCourse.PublicCourseShell
      sections={SIDEBAR_FIXTURE}
      courseTitle={COURSE_TITLE_FIXTURE}
      org={ORG_FIXTURE}
      {activeSlug}
      activeItem={flatItems[activeIndex] ?? null}
      activeFlatIndex={activeIndex}
      totalItems={flatItems.length}
      hasPrev={activeIndex > 0}
      hasNext={activeIndex < flatItems.length - 1}
    >
      <PublicCourse.PublicExerciseView exercise={EXERCISE_FIXTURE} callout={CALLOUT_FIXTURE} labels={QUESTION_LABELS} />
    </PublicCourse.PublicCourseShell>
  {/snippet}
</Story>

<Story name="Sidebar · states only">
  {#snippet template()}
    <div class="ui:border-border mx-auto max-w-xs border-r">
      <PublicCourse.PublicCourseSidebar sections={SIDEBAR_FIXTURE} activeSlug="hallucination-and-limitations" />
    </div>
  {/snippet}
</Story>

<Story name="Bottom nav · ring variant">
  {#snippet template()}
    <div class="ui:relative ui:min-h-[200px] ui:bg-background">
      <PublicCourse.PublicCourseBottomNav
        positionLabel="3 / 12"
        sublineLabel="Hallucination & limitations"
        hasPrev
        hasNext
        centerVariant="ring"
        progressPercent={42}
        onPrev={() => console.log('prev')}
        onNext={() => console.log('next')}
        onOpenSheet={() => console.log('open sheet')}
      />
    </div>
  {/snippet}
</Story>

<Story name="Bottom nav · completed lesson">
  {#snippet template()}
    <div class="ui:relative ui:min-h-[200px] ui:bg-background">
      <PublicCourse.PublicCourseBottomNav
        positionLabel="2 / 6"
        sublineLabel="Delving into Data Analysis with Pandas"
        sublineComplete
        hasPrev
        hasNext
        centerVariant="ring"
        progressPercent={33}
        onPrev={() => console.log('prev')}
        onNext={() => console.log('next')}
        onOpenSheet={() => console.log('open sheet')}
      />
    </div>
  {/snippet}
</Story>

<Story name="Mobile sheet · collapse + long course">
  {#snippet template()}
    {@const activeSlug = 'module-10-lesson-4'}
    <div class="ui:mx-auto ui:max-w-sm ui:border ui:border-border">
      <PublicCourse.PublicCourseMobileSheet
        open
        sections={LONG_SIDEBAR_FIXTURE}
        {activeSlug}
        collapseToSectionId="section-10"
        title="Course outline"
        onItemClick={(item: PublicCourseSidebarItem) => console.log('navigate', item.slug)}
      />
    </div>
  {/snippet}
</Story>

<Story name="Callout · inline + full variants">
  {#snippet template()}
    <div class="mx-auto max-w-2xl space-y-8 p-8">
      <div>
        <h3 class="ui:text-muted-foreground mb-2 text-sm font-semibold">Inline · waves (default)</h3>
        <PublicCourse.PublicCourseCallout callout={CALLOUT_FIXTURE} variant="inline" animation="waves" />
      </div>
      <div>
        <h3 class="ui:text-muted-foreground mb-2 text-sm font-semibold">Inline · dotted</h3>
        <PublicCourse.PublicCourseCallout callout={CALLOUT_FIXTURE} variant="inline" animation="dotted" />
      </div>
      <div>
        <h3 class="ui:text-muted-foreground mb-2 text-sm font-semibold">Full (locked item replacement) · waves</h3>
        <PublicCourse.PublicCourseCallout callout={CALLOUT_FIXTURE} variant="full" animation="waves" />
      </div>
      <div>
        <h3 class="ui:text-muted-foreground mb-2 text-sm font-semibold">Full · dotted</h3>
        <PublicCourse.PublicCourseCallout callout={CALLOUT_FIXTURE} variant="full" animation="dotted" />
      </div>
      <div>
        <h3 class="ui:text-muted-foreground mb-2 text-sm font-semibold">Inline · none (no motion)</h3>
        <PublicCourse.PublicCourseCallout callout={CALLOUT_FIXTURE} variant="inline" animation="none" />
      </div>
      <div>
        <h3 class="ui:text-muted-foreground mb-2 text-sm font-semibold">Full (no callout configured)</h3>
        <PublicCourse.PublicCourseCallout callout={null} variant="full" />
      </div>
    </div>
  {/snippet}
</Story>

<Story name="Outline · standalone items between sections">
  {#snippet template()}
    <div class="h-screen w-80">
      <PublicCourse.PublicCourseSidebar
        sections={[
          {
            id: 'intro',
            title: '',
            standalone: true,
            items: [
              SIDEBAR_FIXTURE[0].items[0],
              { kind: 'exercise', id: 'exercise-warmup', slug: 'warm-up-quiz', title: 'Warm-up quiz', isUnlocked: true }
            ]
          },
          SIDEBAR_FIXTURE[0],
          { id: 'checkpoint', title: '', standalone: true, items: [SIDEBAR_FIXTURE[1].items[0]] },
          SIDEBAR_FIXTURE[1]
        ]}
        activeSlug={SIDEBAR_FIXTURE[0].items[0].slug}
        collapsibleSections
      />
    </div>
  {/snippet}
</Story>

<Story name="Pages · public site shell">
  {#snippet template()}
    <PublicCourse.PublicSiteShell
      org={ORG_FIXTURE}
      pageTitle="Instructor playbook"
      breadcrumbs={[{ label: 'Knowledge base', href: '/' }, { label: 'Instructor playbook' }]}
    >
      <article class="mx-auto w-full max-w-3xl p-6">
        <h1 class="text-3xl font-semibold">Instructor playbook</h1>
        <p class="mt-4">A shared reference for planning, teaching, and improving your courses.</p>
      </article>
    </PublicCourse.PublicSiteShell>
  {/snippet}
</Story>

<Story name="Pages · header without organization or title">
  {#snippet template()}
    <PublicCourse.PublicSiteHeader />
  {/snippet}
</Story>

<Story name="Pages · header with page title">
  {#snippet template()}
    <PublicCourse.PublicSiteHeader org={ORG_FIXTURE} pageTitle="Instructor playbook" />
  {/snippet}
</Story>

<Story name="Pages · header with custom actions">
  {#snippet template()}
    <PublicCourse.PublicSiteHeader org={ORG_FIXTURE} pageTitle="Instructor playbook">
      {#snippet headerActions()}<Button size="sm" variant="secondary">Share</Button>{/snippet}
      {#snippet topRight()}<Button size="sm">Open workspace</Button>{/snippet}
    </PublicCourse.PublicSiteHeader>
  {/snippet}
</Story>

<Story name="Pages · shell without attribution">
  {#snippet template()}
    <PublicCourse.PublicSiteShell org={ORG_FIXTURE} pageTitle="Workspace guide" showPoweredBy={false}>
      <p class="p-6">Your organization’s public guide.</p>
    </PublicCourse.PublicSiteShell>
  {/snippet}
</Story>

<Story name="Pages · nested sidebar">
  {#snippet template()}
    <div class="h-96 w-72">
      <PublicCourse.PublicCourseSidebar
        sections={[
          {
            id: 'kbPages',
            title: 'Knowledge base',
            items: [
              { id: 'root', kind: 'lesson', slug: 'guide', title: 'Instructor playbook', isUnlocked: true, depth: 0 },
              {
                id: 'child',
                kind: 'lesson',
                slug: 'objectives',
                title: 'Learning objectives',
                isUnlocked: true,
                depth: 1
              },
              {
                id: 'grandchild',
                kind: 'lesson',
                slug: 'examples',
                title: 'Example objectives',
                isUnlocked: true,
                depth: 2
              }
            ]
          }
        ]}
        activeSlug="objectives"
      />
    </div>
  {/snippet}
</Story>
