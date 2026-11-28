import type { ResolvedContributionItem } from './types';

export function findPluginPageContribution(
  navigationContributions: ResolvedContributionItem[],
  pageContributions: ResolvedContributionItem[],
  navigationTarget: string,
  pluginRouteId: string,
  pageId: string
): ResolvedContributionItem | undefined {
  const navigationContribution = navigationContributions.find(
    (item) =>
      item.target === navigationTarget &&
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
