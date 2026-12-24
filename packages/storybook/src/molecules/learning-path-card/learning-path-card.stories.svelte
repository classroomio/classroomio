<script module lang="ts">
  import { defineMeta } from '@storybook/addon-svelte-csf';
  import { LearningPathCard, type LearningPathCardLabels } from '@cio/ui';
  import { FIELDS } from './fields';

  const { Story } = defineMeta({
    title: 'Molecules/LearningPathCard',
    component: LearningPathCard,
    parameters: { layout: 'centered', controls: { include: FIELDS } },
    tags: ['autodocs']
  });

  const labels: LearningPathCardLabels = {
    badge: 'Learning Path',
    course: 'course',
    courses: 'courses',
    certificateEarned: 'Certificate earned',
    adminContinueSetup: 'Continue setup',
    adminManage: 'Manage',
    viewCertificate: 'View certificate',
    viewPath: 'View path',
    startLearning: 'Start learning',
    continueLearning: 'Continue learning',
    statusDraft: 'Draft',
    statusActive: 'Active',
    statusArchived: 'Archived',
    progressLabel: 'progress',
    of: 'of',
    coursesCompleted: 'courses completed',
    earnedOn: 'Earned on',
    addFirstCourse: '+ Add your first course',
    moreCourses: 'more courses'
  };

  const previewCourses = [
    { title: 'Getting started', coverImage: null },
    { title: 'Core skills', coverImage: null },
    { title: 'Advanced practice', coverImage: null }
  ];

  const COVER_GRADIENT = 'linear-gradient(135deg, oklch(0.488 0.243 264.376), oklch(0.623 0.214 259.815))';
</script>

<Story name="LMS in progress">
  {#snippet template()}
    <div class="w-80">
      <LearningPathCard
        href="/lms/paths/intro-to-web-development"
        name="Full-Stack Web Development Career Path"
        description="Master HTML, CSS, JavaScript, React, and Node.js by building real-world applications step by step."
        coverGradient={COVER_GRADIENT}
        courseCount={8}
        totalHours={42}
        progressPercent={45}
        coursesCompleted={3}
        isLMS
        {labels}
      />
    </div>
  {/snippet}
</Story>

<Story name="LMS completed with certificate">
  {#snippet template()}
    <div class="w-80">
      <LearningPathCard
        href="/lms/paths/intro-to-web-development"
        name="Full-Stack Web Development Career Path"
        description="Master HTML, CSS, JavaScript, React, and Node.js by building real-world applications step by step."
        coverGradient={COVER_GRADIENT}
        courseCount={8}
        totalHours={42}
        progressPercent={100}
        coursesCompleted={8}
        certificateEarned
        isLMS
        {labels}
      />
    </div>
  {/snippet}
</Story>

<Story name="LMS completed, no certificate">
  {#snippet template()}
    <div class="w-80">
      <LearningPathCard
        href="/paths/Ab12Cd34"
        name="Full-Stack Web Development Career Path"
        description="Master HTML, CSS, JavaScript, React, and Node.js by building real-world applications step by step."
        coverGradient={COVER_GRADIENT}
        courseCount={8}
        progressPercent={100}
        coursesCompleted={8}
        isLMS
        {labels}
      />
    </div>
  {/snippet}
</Story>

<Story name="Admin — draft">
  {#snippet template()}
    <div class="w-80">
      <LearningPathCard
        href="/lms/paths/intro-to-web-development"
        name="Full-Stack Web Development Career Path"
        description="Master HTML, CSS, JavaScript, React, and Node.js by building real-world applications step by step."
        coverGradient={COVER_GRADIENT}
        courseCount={4}
        totalHours={26}
        progressPercent={0}
        coursesCompleted={0}
        status="DRAFT"
        isAdmin
        {labels}
      />
    </div>
  {/snippet}
</Story>

<Story name="Admin — active">
  {#snippet template()}
    <div class="w-80">
      <LearningPathCard
        href="/lms/paths/intro-to-web-development"
        name="Full-Stack Web Development Career Path"
        description="Master HTML, CSS, JavaScript, React, and Node.js by building real-world applications step by step."
        coverGradient={COVER_GRADIENT}
        courseCount={8}
        totalHours={42}
        progressPercent={0}
        coursesCompleted={0}
        status="ACTIVE"
        isAdmin
        {labels}
      />
    </div>
  {/snippet}
</Story>

<Story name="Admin — with overlay and footer">
  {#snippet template()}
    <div class="w-80">
      <LearningPathCard
        href="/paths/1GlQpMod"
        name="Full-Stack Web Development Career Path"
        description="Master HTML, CSS, JavaScript, React, and Node.js by building real-world applications step by step."
        coverGradient={COVER_GRADIENT}
        courseCount={8}
        totalHours={42}
        status="ACTIVE"
        isAdmin
        {labels}
      >
        {#snippet overlay()}
          <button
            type="button"
            aria-label="Path actions"
            class="rounded-md bg-white/90 px-2 py-1 text-xs font-semibold"
          >
            •••
          </button>
        {/snippet}
        {#snippet footer()}
          <div class="flex w-full items-center justify-between">
            <span class="text-xs font-semibold text-emerald-600">Published</span>
            <span class="text-xs text-gray-500">12 learners</span>
          </div>
        {/snippet}
      </LearningPathCard>
    </div>
  {/snippet}
</Story>

<Story name="Explore — view path CTA">
  {#snippet template()}
    <div class="w-80">
      <LearningPathCard
        href="/lms/paths/intro-to-web-development"
        name="Full-Stack Web Development Career Path"
        description="Master HTML, CSS, JavaScript, React, and Node.js by building real-world applications step by step."
        coverGradient={COVER_GRADIENT}
        courseCount={8}
        totalHours={42}
        progressPercent={0}
        coursesCompleted={0}
        isExplore
        {labels}
      />
    </div>
  {/snippet}
</Story>

<Story name="With cover image">
  {#snippet template()}
    <div class="w-80">
      <LearningPathCard
        href="/lms/paths/intro-to-web-development"
        name="Data Science with Python and Pandas"
        description="Learn data analysis, visualization, and machine learning fundamentals using Python and Pandas."
        coverImage="https://images.unsplash.com/photo-1515879218367-8466d910aaa4?w=400&q=60"
        courseCount={6}
        totalHours={30}
        progressPercent={70}
        coursesCompleted={4}
        isLMS
        {labels}
      />
    </div>
  {/snippet}
</Story>

<Story name="With duration and cover alt text">
  {#snippet template()}
    <div class="w-80">
      <LearningPathCard
        href="/lms/paths/data-science"
        name="Data Science with Python and Pandas"
        description="Learn data analysis, visualization, and machine learning fundamentals using Python and Pandas."
        coverImage="https://images.unsplash.com/photo-1515879218367-8466d910aaa4?w=400&q=60"
        coverImageAlt="Code on a laptop screen"
        durationLabel="6 h 30 min"
        courseCount={6}
        isExplore
        {labels}
      />
    </div>
  {/snippet}
</Story>

<Story name="Certificate view">
  {#snippet template()}
    <div class="w-80">
      <LearningPathCard
        href="/paths/Ab12Cd34"
        name="Full-Stack Web Development Career Path"
        description="Master HTML, CSS, JavaScript, React, and Node.js by building real-world applications step by step."
        coverGradient={COVER_GRADIENT}
        courseCount={8}
        progressPercent={100}
        coursesCompleted={8}
        certificateEarned
        certificateEarnedAt="2026-09-20T00:00:00Z"
        isCertificateView
        {labels}
      />
    </div>
  {/snippet}
</Story>

<Story name="Certificate view — completed, no certificate">
  {#snippet template()}
    <div class="w-80">
      <LearningPathCard
        href="/paths/Ab12Cd34"
        name="Full-Stack Web Development Career Path"
        description="Master HTML, CSS, JavaScript, React, and Node.js by building real-world applications step by step."
        coverGradient={COVER_GRADIENT}
        courseCount={8}
        progressPercent={100}
        coursesCompleted={8}
        certificateEarnedAt="2026-09-20T00:00:00Z"
        isCertificateView
        {labels}
      />
    </div>
  {/snippet}
</Story>

{#snippet fanCard(courseCount: number, coverCount: number, isAdmin: boolean)}
  <div class="w-80 pt-24">
    <LearningPathCard
      href="/paths/onboarding-essentials"
      name="Onboarding Essentials"
      description="Everything a new customer needs in their first two weeks."
      {courseCount}
      previewCourses={previewCourses.slice(0, coverCount)}
      {isAdmin}
      {labels}
    />
  </div>
{/snippet}

<Story name="Fan: no courses">
  {#snippet template()}
    {@render fanCard(0, 0, true)}
  {/snippet}
</Story>

<Story name="Fan: 1 course">
  {#snippet template()}
    {@render fanCard(1, 1, false)}
  {/snippet}
</Story>

<Story name="Fan: 2 courses">
  {#snippet template()}
    {@render fanCard(2, 2, false)}
  {/snippet}
</Story>

<Story name="Fan: 3 courses">
  {#snippet template()}
    {@render fanCard(3, 3, false)}
  {/snippet}
</Story>

<Story name="Fan: 20 courses">
  {#snippet template()}
    {@render fanCard(20, 3, false)}
  {/snippet}
</Story>
