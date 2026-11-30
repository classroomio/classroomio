import type { MetaTagsProps } from 'svelte-meta-tags';
import type { CourseBySlugWithOrg, GetCourseBySlugRequest } from '$features/course/utils/types';
import type { GetOrganizationRequest } from '$features/org/utils/types';
import type { AccountOrg } from '$features/app/types';
import { toPublicOrg } from '$features/app/public-org';
import { classroomio, type InferResponseType } from '$lib/utils/services/api';
import { getApiKeyHeaders, safeServerApi } from '$lib/utils/services/api/server';
import { error, redirect } from '@sveltejs/kit';

type GetCourseBySlugSuccess = Extract<InferResponseType<GetCourseBySlugRequest>, { success: true }>;
type GetOrganizationSuccess = Extract<InferResponseType<GetOrganizationRequest>, { success: true }>;

type GetPublicCourseRequest = (typeof classroomio)['org-site']['course'][':courseSlug']['$get'];
type GetMergedCourseRedirectRequest = (typeof classroomio)['course']['merge']['redirect'][':slug']['$get'];
type GetMergedCourseRedirectSuccess = Extract<InferResponseType<GetMergedCourseRedirectRequest>, { success: true }>;
type GetPublicCourseSuccess = Extract<InferResponseType<GetPublicCourseRequest>, { success: true }>;

export const load = async ({ params = { slug: '' }, parent, url }) => {
  const publicTreeRequest = safeServerApi<GetPublicCourseSuccess>(() =>
    classroomio['org-site'].course[':courseSlug'].$get({ param: { courseSlug: params.slug } }, getApiKeyHeaders())
  );
  const courseRequest = safeServerApi<GetCourseBySlugSuccess>(() =>
    classroomio.course.slug[':slug'].$get(
      {
        param: { slug: params.slug }
      },
      getApiKeyHeaders()
    )
  );
  const { org: parentOrg } = await parent();

  // PUBLIC courses are served by the anonymous org-site endpoint and bypass the
  // regular landing page entirely — redirect straight to the first item.
  const publicTreeResult = await publicTreeRequest;

  if (publicTreeResult.ok && publicTreeResult.body.data.items.length > 0) {
    const firstItem = publicTreeResult.body.data.items[0]!;
    throw redirect(302, `/course/${params.slug}/lesson/${firstItem.slug}`);
  }

  const courseResult = await courseRequest;

  if (!courseResult.ok || !courseResult.body.data) {
    const mergedResult = await safeServerApi<GetMergedCourseRedirectSuccess>(() =>
      classroomio.course.merge.redirect[':slug'].$get({ param: { slug: params.slug } }, getApiKeyHeaders())
    );
    const mergedSlug = mergedResult.ok ? mergedResult.body.data?.slug : null;
    if (mergedSlug) throw redirect(301, `/course/${mergedSlug}`);

    console.error('Failed to fetch course:', courseResult);

    throw error(404, 'Course not found');
  }

  const course = courseResult.body.data as CourseBySlugWithOrg;

  let org = parentOrg ?? null;
  const courseOrgSiteName = course.org?.siteName;

  if (!org && courseOrgSiteName) {
    const organizationResult = await safeServerApi<GetOrganizationSuccess>(() =>
      classroomio.organization.$get(
        {
          query: { siteName: courseOrgSiteName }
        },
        getApiKeyHeaders()
      )
    );

    if (organizationResult.ok) {
      const organization = organizationResult.body.data[0];
      org = organization ? toPublicOrg(organization as AccountOrg) : null;
    } else {
      console.error('Failed to fetch course organization:', organizationResult);
    }
  }

  const canonicalUrl = new URL(url.pathname, url.origin).href;
  const ogImage = course.bannerImage || '';

  const pageMetaTags = Object.freeze({
    title: course.title,
    description: course.description,
    canonical: canonicalUrl,
    openGraph: {
      type: 'website',
      url: canonicalUrl,
      title: course.title,
      description: course.description,
      images: [
        {
          url: ogImage,
          alt: course.title,
          width: 1200,
          height: 630,
          secureUrl: ogImage.startsWith('https://') ? ogImage : undefined,
          type: 'image/jpeg'
        }
      ]
    },
    twitter: {
      handle: '@classroomio',
      site: '@classroomio',
      cardType: 'summary_large_image' as const,
      title: course.title,
      description: course.description,
      image: ogImage || undefined,
      imageAlt: course.title
    }
  }) satisfies MetaTagsProps;

  return {
    slug: params.slug,
    course,
    org,
    pageMetaTags
  };
};
