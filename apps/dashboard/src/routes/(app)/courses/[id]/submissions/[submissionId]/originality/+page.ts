import { resolveReportReturnPath } from '$features/originality/utils/routes';

export const load = ({ params, url }) => {
  const courseId = params.id;

  return {
    courseId,
    submissionId: params.submissionId,
    exerciseId: url.searchParams.get('exercise'),
    returnPath: resolveReportReturnPath(courseId, url.searchParams.get('returnTo'))
  };
};
