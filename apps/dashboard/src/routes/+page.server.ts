import { redirect } from '@sveltejs/kit';
import { classroomio, type InferResponseType } from '$lib/utils/services/api';
import { safeServerApi } from '$lib/utils/services/api/server';
import { resolveStudentHomeRedirect } from '$features/org/api/student-home.server';

type GetPublicCoursesRequest = typeof classroomio.organization.courses.public.$get;
type GetPublicCoursesSuccess = Extract<InferResponseType<GetPublicCoursesRequest>, { success: true }>;
type GetPublicLearningPathsRequest = (typeof classroomio.organization)['learning-paths']['public']['$get'];
type GetPublicLearningPathsSuccess = Extract<InferResponseType<GetPublicLearningPathsRequest>, { success: true }>;
type GetLandingHeroVideoRequest = (typeof classroomio.organization)['landing-page']['hero-video']['public']['$get'];
type GetLandingHeroVideoSuccess = Extract<InferResponseType<GetLandingHeroVideoRequest>, { success: true }>;

type GetPublicLandingPageRequest = (typeof classroomio.organization)['landing-page']['public']['$get'];
type GetPublicLandingPageSuccess = Extract<InferResponseType<GetPublicLandingPageRequest>, { success: true }>;

export const load = async ({ parent, cookies }) => {
  const { isOrgSite, orgSiteName, org, locals } = await parent();

  const studentHomePath = await resolveStudentHomeRedirect({ isOrgSite, org, locals, cookies });
  if (studentHomePath) {
    redirect(303, studentHomePath);
  }

  if (!isOrgSite || !org) {
    return {
      isOrgSite: false as const,
      org: null,
      orgSiteName: '',
      courses: [],
      hasMoreCourses: false,
      learningPaths: [],
      hasMoreLearningPaths: false,
      heroVideo: null,
      pluginDescriptor: null
    };
  }

  const siteName = orgSiteName || org.siteName;
  if (!siteName) {
    return {
      isOrgSite: true as const,
      org,
      orgSiteName,
      courses: [],
      hasMoreCourses: false,
      learningPaths: [],
      hasMoreLearningPaths: false,
      heroVideo: null,
      pluginDescriptor: null
    };
  }

  const [coursesResult, learningPathsResult, heroVideoResult] = await Promise.all([
    safeServerApi<GetPublicCoursesSuccess>(() =>
      classroomio.organization.courses.public.$get({
        query: { siteName }
      })
    ),
    safeServerApi<GetPublicLearningPathsSuccess>(() =>
      classroomio.organization['learning-paths'].public.$get({
        query: { siteName }
      })
    ),
    safeServerApi<GetLandingHeroVideoSuccess>(() =>
      classroomio.organization['landing-page']['hero-video'].public.$get({
        query: { siteName }
      })
    )
  ]);

  const courseData = coursesResult.ok ? coursesResult.body.data : { courses: [], hasMoreCourses: false };
  const learningPathData = learningPathsResult.ok
    ? learningPathsResult.body.data
    : { learningPaths: [], hasMoreLearningPaths: false };

  const heroVideo = heroVideoResult.ok ? heroVideoResult.body.data.heroVideo : null;

  const rawLanding = (org.landingpage ?? {}) as Record<string, unknown>;
  const appearance = rawLanding.appearance as Record<string, unknown> | undefined;

  let pluginDescriptor = null;
  if (appearance?.kind === 'plugin') {
    const landingResult = await safeServerApi<GetPublicLandingPageSuccess>(() =>
      classroomio.organization['landing-page'].public.$get({
        query: { siteName }
      })
    );

    if (landingResult.ok && landingResult.body.data.isPlugin && landingResult.body.data.pluginDescriptor) {
      pluginDescriptor = landingResult.body.data.pluginDescriptor;
    }
  }

  return {
    isOrgSite: true as const,
    org,
    orgSiteName,
    courses: courseData.courses,
    hasMoreCourses: courseData.hasMoreCourses,
    learningPaths: learningPathData.learningPaths,
    hasMoreLearningPaths: learningPathData.hasMoreLearningPaths,
    heroVideo,
    pluginDescriptor
  };
};
