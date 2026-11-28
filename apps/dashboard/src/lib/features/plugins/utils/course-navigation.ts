import type { ResolvedContributionItem } from './types';

export function findCoursePluginPageContribution(
  navigationContributions: ResolvedContributionItem[],
  pageContributions: ResolvedContributionItem[],
  pluginRouteId: string,
  pageId: string
): ResolvedContributionItem | undefined {
  const navigationContribution = navigationContributions.find(
    (item) =>
      item.target === 'course.navigation' &&
      item.page === pageId &&
      (item.pluginId === pluginRouteId || item.pluginSlug === pluginRouteId)
  );
  if (!navigationContribution) return undefined;

  return pageContributions.find(
    (item) =>
      item.installationId === navigationContribution.installationId &&
      item.pluginId === navigationContribution.pluginId &&
      item.contributionId === navigationContribution.page &&
      item.target === 'plugin.page' &&
      Boolean(item.artifactUrl)
  );
}
