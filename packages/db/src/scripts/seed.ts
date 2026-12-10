import 'dotenv/config';

import { seedAccount } from '@db/utils/seed/account';
import { seedCompliance } from '@db/utils/seed/compliance';
import { seedKbPages } from '@db/utils/seed/kb';
import { MVC_SECTION_ID, PANDAS_SECTION_ID, REACT_SECTION_ID, seedCourseSections } from '@db/utils/seed/courseSection';
import { seedCourseraDummyCourses } from '@db/utils/seed/courseraDummyCourses';
import { EARLY_ADOPTER_COURSE_ID, seedCourses } from '@db/utils/seed/course';
import { seedExercise } from '@db/utils/seed/exercise';
import { seedExerciseTemplates } from '@db/utils/seed/exerciseTemplate';
import { seedGroup } from '@db/utils/seed/group';
import { seedGroupmembers } from '@db/utils/seed/groupmember';
import { seedLearnerLifecycle } from '@db/utils/seed/learnerLifecycle';
import { seedLearningPaths } from '@db/utils/seed/learningPath';
import { type LessonTemplate, seedLessons } from '@db/utils/seed/lesson';
import { seedNewsfeedThreads } from '@db/utils/seed/newsfeedThreads';
import { seedOrganization } from '@db/utils/seed/organization';
import { seedOrganizationMember } from '@db/utils/seed/organizationmember';
import {
  seedEarlyAdopterOrganizationPlan,
  seedEnterpriseOrganizationPlan,
  seedGrowthOrganizationPlan,
  seedScaleOrganizationPlan,
  seedStarterOrganizationPlan,
  seedTestOrganizationPlan
} from '@db/utils/seed/organizationPlan';
import { seedProfile } from '@db/utils/seed/profile';
import { seedQuestionTypes } from '@db/utils/seed/questionType';
import { seedQuestions } from '@db/utils/seed/question';
import { seedReactCoursePeopleProgress } from '@db/utils/seed/reactCoursePeopleProgress';
import { seedRoles } from '@db/utils/seed/role';
import { seedScormActivities } from '@db/utils/seed/scormActivities';
import { seedSubmissions } from '@db/utils/seed/submission';
import { seedUsers } from '@db/utils/seed/users';
import {
  backfillCohortCourseEnrollmentGrants,
  backfillMissingCourseEnrollmentGrants
} from '@db/queries/learning-path/enrollment-grant';
import { resetLaunchTemplates, seedLaunchTemplates } from '@db/utils/seed/platform-templates/insert';
import usersData from '../../users.json';

// Constants for IDs used across multiple seed functions
const TEST_ORG_ID = '1a1dcddd-1abc-4f72-b644-0bd18191a289';
const ADMIN_USER_ID = '7ac00503-8519-43c8-a5ea-b79aeca900b1';
const MVC_GROUP_ID = 'c6b022fd-fff3-4f09-8960-c9cb06819761';
const REACT_GROUP_ID = '04a250f1-bcb9-4e0d-a3d4-a01096e7a105';
const PANDAS_GROUP_ID = '0789ced2-b8f3-472c-97ff-bdde1e80dddf';
const MVC_COURSE_ID = '98e6e798-f0bd-4f9d-a6f5-ce0816a4f97e';
const REACT_COURSE_ID = '16e3bc8d-5d1b-4708-988e-93abae288ccf';
const PANDAS_COURSE_ID = 'f0a85d18-aff4-412f-b8e6-3b34ef098dce';
const STUDENT_USER_ID = '0c256e75-aa40-4f62-8d30-0217ca1c60d9';
const ENTERPRISE_ORG_ID = '2b8f4a1c-6d3e-4b2a-9f7e-1c4d8a6e9b0f';
const ENTERPRISE_ADMIN_USER_ID = '3c9052de-7e4f-4c3a-8d8e-2d5e9b7f1a3c';
const ENTERPRISE_STUDENT_USER_ID = '4da163ef-8050-4d4b-9c9f-3e6fac802b4d';
const EARLY_ADOPTER_ORG_ID = '5c7d4b2e-8f5a-4c3b-ae8f-2d6e9c1b0f5a';
const EARLY_ADOPTER_ADMIN_USER_ID = '6e0163ff-9161-4d4b-be9f-3e7fbd913c5e';
const EARLY_ADOPTER_STUDENT_USER_ID = '7fb274aa-a272-4e5c-cf0a-4f8cce024d6f';
const EARLY_ADOPTER_GROUP_ID = '8ac385bb-b383-4f6d-d01b-5a9ddf135e7a';
const STARTER_ORG_ID = '9bd496cc-c494-4a7e-e12c-6b8eed246f8b';
const GROWTH_ORG_ID = '0ce5a7dd-d5a5-4b8f-f23d-7c9ffe357a9c';
const SCALE_ORG_ID = '1df6b8ee-e6b6-4c9a-034e-8da0ff468bad';

const orderedSeeds = [
  'roles',
  'submissions',
  'question-types',
  'users',
  'profiles',
  'accounts',
  'organizations',
  'organization-members',
  'organization-plan',
  'groups',
  'group-members',
  'courses',
  'sections',
  'lessons',
  'exercises',
  'questions',
  'templates',
  'coursera-dummy-courses',
  'compliance',
  'react-people-progress',
  'learner-lifecycle',
  'learning-paths',
  'newsfeed-threads',
  'launch-templates',
  'scorm-activities',
  'kbPages'
] as const;

type SeedName = (typeof orderedSeeds)[number];
type DemoOrganizationSlug = 'udemy-test' | 'coursera-test' | 'skillshare-test';

interface DemoOrganizationSeedConfig {
  organizationId: string;
  userIds: string[];
  groupIds: string[];
  seedNames: SeedName[];
}

const COMMON_ORGANIZATION_SEEDS: SeedName[] = [
  'roles',
  'submissions',
  'question-types',
  'users',
  'profiles',
  'accounts',
  'organizations',
  'organization-members'
];

const DEMO_ORGANIZATION_SEEDS: Record<DemoOrganizationSlug, DemoOrganizationSeedConfig> = {
  'udemy-test': {
    organizationId: TEST_ORG_ID,
    userIds: [ADMIN_USER_ID, STUDENT_USER_ID],
    groupIds: [MVC_GROUP_ID, REACT_GROUP_ID, PANDAS_GROUP_ID],
    seedNames: [
      ...COMMON_ORGANIZATION_SEEDS,
      'groups',
      'group-members',
      'courses',
      'sections',
      'lessons',
      'exercises',
      'questions',
      'react-people-progress',
      'learner-lifecycle',
      'learning-paths',
      'kbPages'
    ]
  },
  'coursera-test': {
    organizationId: ENTERPRISE_ORG_ID,
    userIds: [ENTERPRISE_ADMIN_USER_ID, ENTERPRISE_STUDENT_USER_ID],
    groupIds: [],
    seedNames: [
      ...COMMON_ORGANIZATION_SEEDS,
      'organization-plan',
      'coursera-dummy-courses',
      'compliance',
      'learning-paths',
      'newsfeed-threads',
      'launch-templates',
      'scorm-activities'
    ]
  },
  'skillshare-test': {
    organizationId: EARLY_ADOPTER_ORG_ID,
    userIds: [EARLY_ADOPTER_ADMIN_USER_ID, EARLY_ADOPTER_STUDENT_USER_ID],
    groupIds: [EARLY_ADOPTER_GROUP_ID],
    seedNames: [
      ...COMMON_ORGANIZATION_SEEDS,
      'organization-plan',
      'groups',
      'group-members',
      'courses',
      'learning-paths'
    ]
  }
};

function isDemoOrganizationSlug(value: string): value is DemoOrganizationSlug {
  return Object.prototype.hasOwnProperty.call(DEMO_ORGANIZATION_SEEDS, value);
}

function parseCliOptions(): { flags: Set<string>; organization?: DemoOrganizationSlug } {
  const args = process.argv.slice(2);
  const flags = new Set<string>();
  let organization: DemoOrganizationSlug | undefined;

  for (let index = 0; index < args.length; index++) {
    const arg = args[index];

    if (arg === '--organization') {
      const organizationValue = args[index + 1];
      if (!organizationValue || organizationValue.startsWith('-')) {
        throw new Error('--organization requires a value');
      }
      if (!isDemoOrganizationSlug(organizationValue)) {
        throw new Error(`Unknown seed organization: ${organizationValue}`);
      }

      organization = organizationValue;
      index++;
      continue;
    }

    if (arg.startsWith('--organization=')) {
      const organizationValue = arg.slice('--organization='.length);
      if (!isDemoOrganizationSlug(organizationValue)) {
        throw new Error(`Unknown seed organization: ${organizationValue}`);
      }

      organization = organizationValue;
      continue;
    }

    if (arg.startsWith('--')) {
      flags.add(arg.slice(2));
    } else if (arg.startsWith('-')) {
      flags.add(arg.slice(1));
    }
  }

  return { flags, organization };
}

const cliOptions = parseCliOptions();
const selectedOrganization = cliOptions.organization;
const selectedOrganizationConfig = selectedOrganization ? DEMO_ORGANIZATION_SEEDS[selectedOrganization] : undefined;
const selectedUsersData = selectedOrganizationConfig
  ? usersData.filter((seedUser) => selectedOrganizationConfig.userIds.includes(seedUser.id))
  : usersData;

// Show help message
function showHelp() {
  console.log(`
🌱 Database Seeding CLI

Usage: pnpm seed [flags]

Flags:
  --all, -a                    Run all seed functions (default if no flags provided)
  --organization <site-name>  Limit demo data to udemy-test, coursera-test, or skillshare-test
  --roles                      Seed roles
  --submissions                Seed submission statuses
  --question-types             Seed question types
  --users                     Seed users
  --profiles                  Seed profiles
  --accounts                  Seed accounts
  --organizations             Seed organizations
  --organization-members      Seed organization members
  --organization-plan         Seed enterprise + early adopter plans (plus starter, growth, scale on a full seed)
  --groups                    Seed groups
  --group-members             Seed group members
  --courses                  Seed courses
  --sections                 Seed course sections
  --lessons                  Seed lessons
  --exercises                Seed exercises
  --questions                Seed questions
  --templates                Seed exercise templates
  --coursera-dummy-courses   Seed 40 dummy courses on coursera-test
  --compliance               Seed compliance demo data (coursera-test org)
  --newsfeed-threads         Seed nested newsfeed comment threads (coursera-test org)
  --launch-templates         Seed ClassroomIO launch templates into coursera-test
  --reset                    With --launch-templates, retire the previously seeded templates first
  --react-people-progress    Seed React course students with varied progress (udemy-test)
  --learner-lifecycle        Seed the learner lifecycle roster (udemy-test)
  --learning-paths           Seed learning paths, members, progress caches and grants (all course orgs)
  --scorm-activities         Seed demo SCORM packages (coursera-test, also runs with SEED_SCORM=true)
  --kb-pages                     Seed kbPages demo data (udemy-test org)
  --help, -h                  Show this help message

Examples:
  pnpm seed --organization coursera-test
  pnpm seed --users --profiles
  pnpm seed --all
  pnpm seed --roles --submissions --question-types
`);
}

// Seed function map
const seedFunctions = {
  roles: async () => {
    console.log('📝 Seeding roles...');
    await seedRoles();
  },
  submissions: async () => {
    console.log('📝 Seeding submission statuses...');
    await seedSubmissions();
  },
  'question-types': async () => {
    console.log('📝 Seeding question types...');
    await seedQuestionTypes();
  },
  users: async () => {
    console.log('📝 Seeding users...');
    await seedUsers({ usersData: selectedUsersData });
  },
  profiles: async () => {
    console.log('📝 Seeding profiles...');
    await seedProfile({ usersData: selectedUsersData });
  },
  accounts: async () => {
    console.log('📝 Seeding accounts...');
    // @ts-expect-error missing properties
    await seedAccount({ usersData: selectedUsersData });
  },
  organizations: async () => {
    console.log('📝 Seeding organizations...');
    await seedOrganization({
      testOrgId: TEST_ORG_ID,
      enterpriseOrgId: ENTERPRISE_ORG_ID,
      earlyAdopterOrgId: EARLY_ADOPTER_ORG_ID,
      starterOrgId: STARTER_ORG_ID,
      growthOrgId: GROWTH_ORG_ID,
      scaleOrgId: SCALE_ORG_ID,
      selectedOrganizationId: selectedOrganizationConfig?.organizationId
    });
  },
  'organization-members': async () => {
    console.log('📝 Seeding organization members...');
    await seedOrganizationMember({
      testOrgId: TEST_ORG_ID,
      adminUserId: ADMIN_USER_ID,
      studentUserId: STUDENT_USER_ID,
      enterpriseOrgId: ENTERPRISE_ORG_ID,
      enterpriseAdminUserId: ENTERPRISE_ADMIN_USER_ID,
      enterpriseStudentUserId: ENTERPRISE_STUDENT_USER_ID,
      earlyAdopterOrgId: EARLY_ADOPTER_ORG_ID,
      earlyAdopterAdminUserId: EARLY_ADOPTER_ADMIN_USER_ID,
      earlyAdopterStudentUserId: EARLY_ADOPTER_STUDENT_USER_ID,
      starterOrgId: STARTER_ORG_ID,
      starterAdminUserId: ADMIN_USER_ID,
      starterStudentUserId: STUDENT_USER_ID,
      growthOrgId: GROWTH_ORG_ID,
      growthAdminUserId: ENTERPRISE_ADMIN_USER_ID,
      growthStudentUserId: ENTERPRISE_STUDENT_USER_ID,
      scaleOrgId: SCALE_ORG_ID,
      scaleAdminUserId: EARLY_ADOPTER_ADMIN_USER_ID,
      scaleStudentUserId: EARLY_ADOPTER_STUDENT_USER_ID,
      selectedOrganizationId: selectedOrganizationConfig?.organizationId
    });
  },
  'organization-plan': async () => {
    if (!selectedOrganization || selectedOrganization === 'udemy-test') {
      await seedTestOrganizationPlan({ testOrgId: TEST_ORG_ID });
    }

    if (!selectedOrganization || selectedOrganization === 'coursera-test') {
      console.log('📝 Seeding enterprise organization plan...');
      await seedEnterpriseOrganizationPlan({ enterpriseOrgId: ENTERPRISE_ORG_ID });
    }

    if (!selectedOrganization || selectedOrganization === 'skillshare-test') {
      console.log('📝 Seeding early adopter organization plan...');
      await seedEarlyAdopterOrganizationPlan({ earlyAdopterOrgId: EARLY_ADOPTER_ORG_ID });
    }

    if (!selectedOrganization) {
      console.log('📝 Seeding starter organization plan...');
      await seedStarterOrganizationPlan({ starterOrgId: STARTER_ORG_ID });
      console.log('📝 Seeding growth organization plan...');
      await seedGrowthOrganizationPlan({ growthOrgId: GROWTH_ORG_ID });
      console.log('📝 Seeding scale organization plan...');
      await seedScaleOrganizationPlan({ scaleOrgId: SCALE_ORG_ID });
    }
  },
  groups: async () => {
    console.log('📝 Seeding groups...');
    await seedGroup({
      mvcGroupId: MVC_GROUP_ID,
      reactGroupId: REACT_GROUP_ID,
      pandasGroupId: PANDAS_GROUP_ID,
      testOrgId: TEST_ORG_ID,
      earlyAdopterGroupId: EARLY_ADOPTER_GROUP_ID,
      earlyAdopterOrgId: EARLY_ADOPTER_ORG_ID,
      selectedOrganizationId: selectedOrganizationConfig?.organizationId
    });
  },
  'group-members': async () => {
    console.log('📝 Seeding group members...');
    await seedGroupmembers({
      mvcGroupId: MVC_GROUP_ID,
      reactGroupId: REACT_GROUP_ID,
      pandasGroupId: PANDAS_GROUP_ID,
      adminUserId: ADMIN_USER_ID,
      studentUserId: STUDENT_USER_ID,
      earlyAdopterGroupId: EARLY_ADOPTER_GROUP_ID,
      earlyAdopterAdminUserId: EARLY_ADOPTER_ADMIN_USER_ID,
      earlyAdopterStudentUserId: EARLY_ADOPTER_STUDENT_USER_ID,
      selectedGroupIds: selectedOrganizationConfig?.groupIds
    });
  },
  courses: async () => {
    console.log('📝 Seeding courses...');
    await seedCourses({
      mvcGroupId: MVC_GROUP_ID,
      reactGroupId: REACT_GROUP_ID,
      pandasGroupId: PANDAS_GROUP_ID,
      earlyAdopterGroupId: EARLY_ADOPTER_GROUP_ID,
      selectedGroupIds: selectedOrganizationConfig?.groupIds
    });
  },
  sections: async () => {
    console.log('📝 Seeding course sections...');
    await seedCourseSections({
      mvcCourseId: MVC_COURSE_ID,
      reactCourseId: REACT_COURSE_ID,
      pandasCourseId: PANDAS_COURSE_ID
    });
  },
  lessons: async () => {
    console.log('📝 Seeding lessons...');
    const lessonParams: LessonTemplate = {
      mvcCourseId: MVC_COURSE_ID,
      adminUserId: ADMIN_USER_ID,
      reactCourseId: REACT_COURSE_ID,
      pandasCourseId: PANDAS_COURSE_ID,
      mvcSectionId: MVC_SECTION_ID,
      reactSectionId: REACT_SECTION_ID,
      pandasSectionId: PANDAS_SECTION_ID
    };
    await seedLessons(lessonParams);
  },
  exercises: async () => {
    console.log('📝 Seeding exercises...');
    await seedExercise({
      mvcSectionId: MVC_SECTION_ID,
      reactSectionId: REACT_SECTION_ID,
      pandasSectionId: PANDAS_SECTION_ID
    });
  },
  questions: async () => {
    console.log('📝 Seeding questions...');
    // sequence fix for id error
    // await db.execute(
    //   sql`SELECT setval(pg_get_serial_sequence('question', 'id'), COALESCE(MAX(id), 1), true) FROM question;`
    // );
    await seedQuestions();
  },
  templates: async () => {
    console.log('📝 Seeding exercise templates...');
    await seedExerciseTemplates();
  },
  'coursera-dummy-courses': async () => {
    console.log('📝 Seeding 40 dummy courses (coursera-test)...');
    await seedCourseraDummyCourses({
      enterpriseOrgId: ENTERPRISE_ORG_ID,
      enterpriseAdminUserId: ENTERPRISE_ADMIN_USER_ID,
      enterpriseStudentUserId: ENTERPRISE_STUDENT_USER_ID
    });
  },
  compliance: async () => {
    console.log('📝 Seeding compliance demo data (coursera-test)...');
    await seedCompliance({ enterpriseOrgId: ENTERPRISE_ORG_ID });
  },
  kbPages: async () => {
    await seedKbPages({
      testOrgId: TEST_ORG_ID,
      adminUserId: ADMIN_USER_ID,
      studentUserId: STUDENT_USER_ID,
      mvcCourseId: MVC_COURSE_ID,
      reactCourseId: REACT_COURSE_ID
    });
  },
  'learner-lifecycle': async () => {
    console.log('📝 Seeding learner lifecycle roster (udemy-test)...');
    await seedLearnerLifecycle({
      testOrgId: TEST_ORG_ID,
      reactGroupId: REACT_GROUP_ID,
      reactCourseId: REACT_COURSE_ID
    });
  },
  'learning-paths': async () => {
    console.log('📝 Seeding learning paths...');
    await seedLearningPaths({
      testOrgId: TEST_ORG_ID,
      adminUserId: ADMIN_USER_ID,
      mvcCourseId: MVC_COURSE_ID,
      reactCourseId: REACT_COURSE_ID,
      pandasCourseId: PANDAS_COURSE_ID,
      existingStudentUserId: STUDENT_USER_ID,
      enterpriseOrgId: ENTERPRISE_ORG_ID,
      enterpriseAdminUserId: ENTERPRISE_ADMIN_USER_ID,
      enterpriseStudentUserId: ENTERPRISE_STUDENT_USER_ID,
      earlyAdopterOrgId: EARLY_ADOPTER_ORG_ID,
      earlyAdopterAdminUserId: EARLY_ADOPTER_ADMIN_USER_ID,
      earlyAdopterStudentUserId: EARLY_ADOPTER_STUDENT_USER_ID,
      earlyAdopterGroupId: EARLY_ADOPTER_GROUP_ID,
      earlyAdopterCourseId: EARLY_ADOPTER_COURSE_ID,
      selectedOrganizationId: selectedOrganizationConfig?.organizationId
    });
  },
  'newsfeed-threads': async () => {
    console.log('📝 Seeding nested newsfeed threads (coursera-test)...');
    await seedNewsfeedThreads({ enterpriseOrgId: ENTERPRISE_ORG_ID });
  },
  'launch-templates': async () => {
    if (cliOptions.flags.has('reset')) {
      const retiredCount = await resetLaunchTemplates(ENTERPRISE_ORG_ID);
      console.log(`🧹 Retired ${retiredCount} previously seeded launch templates (coursera-test)`);
    }

    console.log('📝 Seeding ClassroomIO launch templates (coursera-test)...');
    await seedLaunchTemplates(ENTERPRISE_ORG_ID);
  },
  'react-people-progress': async () => {
    console.log('📝 Seeding React course people progress demo (udemy-test)...');
    await seedReactCoursePeopleProgress({
      testOrgId: TEST_ORG_ID,
      reactGroupId: REACT_GROUP_ID,
      reactCourseId: REACT_COURSE_ID,
      existingStudentUserId: STUDENT_USER_ID
    });
  },
  'scorm-activities': async () => {
    if (process.env.SEED_SCORM !== 'true' && !cliOptions.flags.has('scorm-activities')) {
      console.log('⏭️  Skipping scorm-activities: set SEED_SCORM=true to seed demo SCORM packages.');
      return;
    }

    console.log('📝 Seeding SCORM demo data (coursera-test)...');
    await seedScormActivities();
  }
};

async function seed() {
  try {
    const { flags } = cliOptions;

    // Show help if requested
    if (flags.has('help') || flags.has('h')) {
      showHelp();
      process.exit(0);
    }

    const scopeLabel = selectedOrganization ? ` for ${selectedOrganization}` : '';
    console.log(`🌱 Starting seed${scopeLabel}...`);

    // If --all flag or no flags provided, run all seeds
    const runAll = flags.size === 0 || flags.has('all') || flags.has('a');
    const allowedSeeds = selectedOrganizationConfig
      ? new Set(selectedOrganizationConfig.seedNames)
      : new Set<string>(orderedSeeds);

    for (const seedName of orderedSeeds) {
      const wasRequested = runAll || flags.has(seedName);
      if (!wasRequested) {
        continue;
      }

      if (!allowedSeeds.has(seedName)) {
        if (!runAll) {
          console.log(`⏭️  Skipping ${seedName}: not part of the ${selectedOrganization} demo organization.`);
        }

        continue;
      }

      await seedFunctions[seedName]();
    }

    // The seeds write groupmember rows without grants; backfill so
    // student@test.com keeps access on a fresh database.
    try {
      const cohortInserted = await backfillCohortCourseEnrollmentGrants();
      const importInserted = await backfillMissingCourseEnrollmentGrants();
      console.log(`🔑 Backfilled ${cohortInserted} COHORT and ${importInserted} IMPORT course enrollment grants.`);
    } catch (error) {
      console.error('⚠️  Grant backfill after seed failed:', error);
    }

    console.log('✅ Seed completed successfully!');
    process.exit(0);
  } catch (error) {
    console.error('❌ Error seeding database:', error);
    process.exit(1);
  }
}

seed();
