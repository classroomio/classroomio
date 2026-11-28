import { describe, expect, it } from 'vitest';
import type { ResolvedContributionItem } from './types';
import { findPluginPageContribution } from './page-navigation';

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

describe('findPluginPageContribution', () => {
  const navigationContribution = contribution({
    contributionId: 'analytics-navigation',
    target: 'course.navigation',
    renderMode: 'host',
    artifactUrl: undefined,
    page: 'analytics-page'
  });
  const pageContribution = contribution({});

  it.each(['course.navigation', 'lms.navigation'])('resolves a declared page from %s', (navigationTarget) => {
    const targetNavigationContribution = {
      ...navigationContribution,
      target: navigationTarget
    };

    expect(
      findPluginPageContribution(
        [targetNavigationContribution],
        [pageContribution],
        navigationTarget,
        'analytics',
        'analytics-page'
      )
    ).toEqual(pageContribution);
  });

  it('rejects a page that is not declared in visible navigation', () => {
    expect(
      findPluginPageContribution([], [pageContribution], 'course.navigation', 'analytics', 'analytics-page')
    ).toBeUndefined();
  });

  it('rejects a declared page resolved from another installation', () => {
    const otherInstallationPage = contribution({ installationId: 'installation-2' });

    expect(
      findPluginPageContribution(
        [navigationContribution],
        [otherInstallationPage],
        'course.navigation',
        'analytics',
        'analytics-page'
      )
    ).toBeUndefined();
  });

  it('rejects a page without an approved artifact URL', () => {
    const pageWithoutArtifact = contribution({ artifactUrl: undefined });

    expect(
      findPluginPageContribution(
        [navigationContribution],
        [pageWithoutArtifact],
        'course.navigation',
        'com.example.analytics',
        'analytics-page'
      )
    ).toBeUndefined();
  });
});
