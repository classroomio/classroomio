<script lang="ts">
  import { untrack } from 'svelte';
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import * as Dialog from '@cio/ui/base/dialog';
  import * as UnderlineTabs from '@cio/ui/custom/underline-tabs';
  import { Button } from '@cio/ui/base/button';
  import { ROLE } from '@cio/utils/constants';
  import { t } from '$lib/utils/functions/translations';
  import { courseApi } from '$features/course/api';
  import { currentOrg, isOrgAdmin, isStudentLimitReached } from '$lib/utils/store/org';
  import { peopleApi } from '$features/course/api';
  import { orgApi } from '$features/org/api/org.svelte';
  import { DEFAULT_ORG_AUDIENCE_QUERY } from '$features/org/utils/audience-query-utils';
  import { profile } from '$lib/utils/store/user';
  import type { OrgTeamMember } from '$lib/utils/types/org';
  import type { OrgStudent, Tutor } from '$features/people/utils/types';
  import { buildResourceInviteLink } from '$features/people/utils/invite-link-utils';
  import {
    TutorSelectSection,
    ExistingStudentsSection,
    BulkEmailSection,
    InviteLinkSection
  } from '$features/people/components';
  import { UpgradeBanner } from '$features/ui';
  import * as Select from '@cio/ui/base/select';
  import * as Field from '@cio/ui/base/field';
  import { COURSE_DIRECT_COHORT_ID } from '@cio/utils/constants/course-cohort';
  import { buildCohortFilterOptions, getCohortFilter } from '$features/course/utils/cohort-filter';

  interface Props {
    /** Called after the course roster changes so the caller can refresh its list. */
    onMembersChanged?: () => void;
  }

  let { onMembersChanged }: Props = $props();

  let tutors = $state<Tutor[]>([]);
  let selectedIds = $state<string[]>([]);
  let courseId = $derived(courseApi.course?.id ?? '');
  const addPeopleParm = $derived(new URLSearchParams(page.url.search).get('add'));
  const isOpen = $derived(addPeopleParm === 'true');

  const selectedTutors = $derived(tutors.filter((t) => selectedIds.includes(t.id.toString())));
  const INVITE_MODAL = 'course.navItem.people.invite_modal';

  let isLoadingStudents = $state(false);
  let activeTab = $state<'tutors' | 'students' | 'link'>('students');
  const availableStudents = $derived.by(() => getAvailableStudents(orgApi.audience, courseApi.group.people));
  const inviteLink = $derived(buildResourceInviteLink(peopleApi.inviteLink?.token, $currentOrg));

  let chosenJoinTarget = $state<string | null>(null);
  const joinTarget = $derived(chosenJoinTarget ?? defaultJoinTarget());
  const cohortOptions = $derived(
    buildCohortFilterOptions(courseApi.course?.enrollmentGroups ?? [], courseApi.course?.group?.members ?? []).filter(
      (option) => option.cohortId
    )
  );
  const joinCohortName = $derived(cohortOptions.find((option) => option.value === joinTarget)?.name ?? null);

  function enrollmentTarget(): { courseIds?: string[]; cohortIds?: string[] } {
    if (joinTarget === COURSE_DIRECT_COHORT_ID) return { courseIds: [courseId] };

    return { cohortIds: [joinTarget] };
  }

  function defaultJoinTarget(): string {
    const filtered = getCohortFilter(page.url);
    const isLinkedCohort = cohortOptions.some((option) => option.value === filtered);

    return filtered && isLinkedCohort ? filtered : COURSE_DIRECT_COHORT_ID;
  }

  function getTutors(team: OrgTeamMember[]) {
    const existingTutors = courseApi?.group?.tutors || [];
    return team
      .filter((teamMember) => teamMember.verified)
      .filter((teamMember) => !existingTutors.some((t) => t.id === teamMember.profileId))
      .map((teamMember) => ({
        id: teamMember.id,
        text: teamMember.fullname,
        profileId: teamMember.profileId,
        email: teamMember.email
      }));
  }

  function getAvailableStudents(students: OrgStudent[], courseMembers: typeof courseApi.group.people) {
    const enrolledStudentIds = new Set(
      courseMembers
        .filter((member) => Number(member.roleId) === ROLE.STUDENT)
        .map((member) => member.profileId)
        .filter((profileId): profileId is string => Boolean(profileId))
    );

    return students.filter((student) => {
      if (!student.profileId) {
        return false;
      }
      return !enrolledStudentIds.has(student.profileId);
    });
  }

  function setTutors(orgId: string | undefined) {
    if (!orgId || !$isOrgAdmin) return;
    untrack(async () => {
      await orgApi.getOrgTeam();
      if (orgApi.error) {
        console.error('Error fetching teams', orgApi.error);
        return;
      }
      tutors = getTutors(orgApi.teamMembers);
    });
  }

  function loadStudents(orgId: string | undefined) {
    if (!orgId || !$isOrgAdmin) return;

    untrack(async () => {
      isLoadingStudents = true;
      try {
        await orgApi.getOrgAudience(orgId, DEFAULT_ORG_AUDIENCE_QUERY, { abortPrevious: true });
      } finally {
        isLoadingStudents = false;
      }
    });
  }

  async function handleStudentSearch(value: string) {
    const orgId = $currentOrg.id;
    if (!orgId || !$isOrgAdmin) {
      return;
    }

    isLoadingStudents = true;

    try {
      await orgApi.getOrgAudience(
        orgId,
        {
          ...DEFAULT_ORG_AUDIENCE_QUERY,
          search: value.trim() || undefined
        },
        { abortPrevious: true }
      );
    } finally {
      isLoadingStudents = false;
    }
  }

  async function assignExistingStudents(profileIds: string[], sendEmail: boolean) {
    const target = enrollmentTarget();
    const result = await orgApi.assignAudienceToCourses({ profileIds, ...target, sendEmail });

    if (!result) {
      return;
    }

    await courseApi.refreshCourse(courseId, $profile.id);
    onMembersChanged?.();
  }

  async function inviteNewStudents(recipientCsv: string, sendEmail: boolean) {
    const target = enrollmentTarget();
    const response = await orgApi.importAudienceMembers({
      recipientCsv,
      ...target,
      allCourses: false,
      allCohorts: false,
      sendEmail
    });

    if (!response) {
      return;
    }

    await courseApi.refreshCourse(courseId, $profile.id);
    onMembersChanged?.();
  }

  async function generateInviteLink() {
    await peopleApi.generateInviteLink(courseId);
  }

  async function toggleInviteLink(isRevoked: boolean) {
    await peopleApi.toggleInviteLink(courseId, isRevoked);
  }

  async function onSubmit() {
    if (!selectedTutors.length) {
      goto(resolve(page.url.pathname, {}));
      return;
    }
    const members = selectedTutors.map((tutor) => ({
      profileId: tutor.profileId,
      roleId: ROLE.TUTOR,
      email: tutor.email,
      name: tutor.text
    }));
    await peopleApi.add(courseId, members);
    if (peopleApi.success) {
      onMembersChanged?.();
      goto(resolve(page.url.pathname, {}));
    }
  }

  function closeModal() {
    goto(resolve(page.url.pathname, {}));
  }

  $effect(() => {
    setTutors($currentOrg.id);
  });

  $effect(() => {
    if (!isOpen || !courseId) return;
    untrack(() => {
      activeTab = 'students';
      chosenJoinTarget = null;
      void loadStudents($currentOrg.id);
      void peopleApi.getInviteLink(courseId);
    });
  });
</script>

<Dialog.Root
  open={isOpen}
  onOpenChange={(open) => {
    if (!open) closeModal();
  }}
>
  <Dialog.Content class="max-h-[80vh] w-[96vw] max-w-3xl! overflow-y-auto">
    <Dialog.Header>
      <Dialog.Title>{$t('course.navItem.people.invite_modal.title')}</Dialog.Title>
    </Dialog.Header>

    <UnderlineTabs.Root bind:value={activeTab}>
      <UnderlineTabs.List class="flex flex-wrap">
        {#if $isOrgAdmin}
          <UnderlineTabs.Trigger value="tutors">
            {$t(`${INVITE_MODAL}.invite`)}
          </UnderlineTabs.Trigger>
        {/if}
        <UnderlineTabs.Trigger value="students">
          {$t(`${INVITE_MODAL}.invite_students`)}
        </UnderlineTabs.Trigger>
        <UnderlineTabs.Trigger value="link">
          {$t('invite_link.tab_label')}
        </UnderlineTabs.Trigger>
      </UnderlineTabs.List>

      {#if $isOrgAdmin}
        <UnderlineTabs.Content value="tutors">
          <div class="space-y-3">
            <TutorSelectSection
              {tutors}
              bind:selectedIds
              isLoading={orgApi.isLoading}
              helperHref={`/org/${$currentOrg.siteName}/settings/teams`}
            />

            <div class="mt-5 flex flex-row-reverse items-center gap-2">
              <Button variant="secondary" type="button" onclick={onSubmit} loading={peopleApi.isLoading}>
                {$t(`${INVITE_MODAL}.finish`)}
              </Button>
            </div>
          </div>
        </UnderlineTabs.Content>
      {/if}

      <UnderlineTabs.Content value="students">
        <div class="space-y-6">
          {#if cohortOptions.length > 0}
            <Field.Field>
              <Field.Label for="invite-join-target">{$t('course.cohorts.join.label')}</Field.Label>
              <Select.Root type="single" value={joinTarget} onValueChange={(value) => (chosenJoinTarget = value)}>
                <Select.Trigger id="invite-join-target" class="w-full sm:w-72" data-testid="invite-join-target">
                  {joinCohortName ?? $t('course.cohorts.filter.direct')}
                </Select.Trigger>
                <Select.Content>
                  <Select.Item value={COURSE_DIRECT_COHORT_ID} label={$t('course.cohorts.filter.direct')} />
                  <Select.Separator />
                  {#each cohortOptions as option (option.value)}
                    <Select.Item value={option.value} label={option.name ?? ''} />
                  {/each}
                </Select.Content>
              </Select.Root>
              <Field.Description>
                {joinCohortName
                  ? $t('course.cohorts.join.cohort_hint', { cohort: joinCohortName })
                  : $t('course.cohorts.filter.direct_hint')}
              </Field.Description>
            </Field.Field>
          {/if}

          {#if $isOrgAdmin}
            <ExistingStudentsSection
              students={availableStudents}
              isLoading={isLoadingStudents}
              onSearchValueChange={handleStudentSearch}
              onAssign={assignExistingStudents}
            />
          {/if}

          {#if $isStudentLimitReached}
            <UpgradeBanner removeParams={['add']}>{$t(`${INVITE_MODAL}.student_limit_reached`)}</UpgradeBanner>
          {/if}

          <BulkEmailSection onInvite={inviteNewStudents} disabled={$isStudentLimitReached} />
        </div>
      </UnderlineTabs.Content>

      <UnderlineTabs.Content value="link">
        <div class="space-y-6">
          <InviteLinkSection
            link={inviteLink}
            isRevoked={peopleApi.inviteLink?.isRevoked ?? false}
            isLoading={peopleApi.isLoading}
            joinCount={peopleApi.inviteLink?.joinCount}
            descriptionKey="invite_link.course_description"
            onGenerate={generateInviteLink}
            onToggle={toggleInviteLink}
          />

          {#if $isStudentLimitReached}
            <UpgradeBanner removeParams={['add']}>{$t(`${INVITE_MODAL}.student_limit_reached`)}</UpgradeBanner>
          {/if}
        </div>
      </UnderlineTabs.Content>
    </UnderlineTabs.Root>
  </Dialog.Content>
</Dialog.Root>
