export type TemplateShareScopeValue = 'ORGANIZATION' | 'ACCOUNT';

/** Resolves whether a template published to its account is readable by another organization in the same account. */
export type TemplateFamilyScope = {
  courseFamilyRootId: string | null;
  requesterFamilyRootId: string | null;
};

export function isGlobalCourseTemplate(
  course: { isTemplate: boolean; publicForAll: boolean; status: string },
  courseOrgId: string | null,
  platformOrgId: string | undefined
) {
  if (!platformOrgId) return false;

  return course.isTemplate && course.publicForAll && course.status === 'ACTIVE' && courseOrgId === platformOrgId;
}

export function isAccountSharedCourseTemplate(
  course: { isTemplate: boolean; templateShareScope: TemplateShareScopeValue },
  scope: TemplateFamilyScope | undefined
) {
  if (!scope || course.templateShareScope !== 'ACCOUNT' || !course.isTemplate) {
    return false;
  }

  return Boolean(scope.courseFamilyRootId) && scope.courseFamilyRootId === scope.requesterFamilyRootId;
}

/**
 * A course may read a template it is already linked to, including after that
 * template is deleted or unshared: the copy itself is the permission, so any
 * organization in the same account keeps reading it.
 */
export function canReadLinkedTemplate(
  course: { isTemplate: boolean; publicForAll: boolean; templateShareScope: TemplateShareScopeValue },
  courseOrgId: string | null,
  requesterOrgId: string,
  platformOrgId: string | undefined,
  familyScope?: TemplateFamilyScope
) {
  if (!course.isTemplate) return false;
  if (courseOrgId === requesterOrgId) return true;
  if (familyScope?.courseFamilyRootId && familyScope.courseFamilyRootId === familyScope.requesterFamilyRootId) {
    return true;
  }
  if (!platformOrgId) return false;

  return course.publicForAll && courseOrgId === platformOrgId;
}

export function canUseCourseTemplate(
  course: { isTemplate: boolean; publicForAll: boolean; status: string; templateShareScope: TemplateShareScopeValue },
  courseOrgId: string | null,
  requesterOrgId: string,
  platformOrgId: string | undefined,
  familyScope?: TemplateFamilyScope
) {
  if (!course.isTemplate || course.status !== 'ACTIVE') return false;
  if (courseOrgId === requesterOrgId) return true;
  if (isAccountSharedCourseTemplate(course, familyScope)) return true;

  return isGlobalCourseTemplate(course, courseOrgId, platformOrgId);
}
