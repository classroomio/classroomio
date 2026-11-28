import { describe, expect, it } from 'vitest';
import type { ResolvedContributionItem } from './types';
import { findCoursePluginPageContribution } from './course-navigation';

function contribution(overrides: Partial<ResolvedContributionItem>): ResolvedContributionItem {
  return {
    installationId: 'installation-1',
    pluginId: 'com.example.analytics',
    pluginSlug: 'analytics',
    version: '1.0.0',
    contributionId: 'analytics-page',
    target: 'plugin.page',
    renderMode: 'custom',
    artifactUrl: 'https://analytics.plugins.example.com/index.html',
    grantedScopes: [],
    title: 'Analytics',
    order: 0,
    visibility: 'all',
    pageModes: ['view'],
    ...overrides
  };
}

describe('findCoursePluginPageContribution', () => {
  const navigationContribution = contribution({
    contributionId: 'analytics-navigation',
    target: 'course.navigation',
    renderMode: 'host',
    artifactUrl: undefined,
    page: 'analytics-page'
  });
  const pageContribution = contribution({});

  it('resolves a declared page from a matching course navigation item', () => {
    expect(
      findCoursePluginPageContribution([navigationContribution], [pageContribution], 'analytics', 'analytics-page')
    ).toEqual(pageContribution);
  });

  it('rejects a page that is not declared in visible course navigation', () => {
    expect(findCoursePluginPageContribution([], [pageContribution], 'analytics', 'analytics-page')).toBeUndefined();
  });

  it('rejects a declared page resolved from another installation', () => {
    const otherInstallationPage = contribution({ installationId: 'installation-2' });

    expect(
      findCoursePluginPageContribution([navigationContribution], [otherInstallationPage], 'analytics', 'analytics-page')
    ).toBeUndefined();
  });

  it('rejects a page without an approved artifact URL', () => {
    const pageWithoutArtifact = contribution({ artifactUrl: undefined });

    expect(
      findCoursePluginPageContribution(
        [navigationContribution],
        [pageWithoutArtifact],
        'com.example.analytics',
        'analytics-page'
      )
    ).toBeUndefined();
  });
});
