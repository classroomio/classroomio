import { getContext, setContext } from 'svelte';
import { t } from '$lib/utils/functions/translations';
import { findChromeIssue, type ChromeIssueCode } from './navigation-utils';

const CHROME_ISSUES_CONTEXT_KEY = Symbol('siteChromeIssues');

export type ChromeErrorLookup = (path: string) => string;

/**
 * Shares the schema validation of the chrome draft with every field in the navigation panel. A field asks for
 * the translated error at its own path and gets an empty string when it is valid.
 */
export function setChromeIssuesContext(getIssues: () => Record<string, ChromeIssueCode>): void {
  setContext<ChromeErrorLookup>(CHROME_ISSUES_CONTEXT_KEY, (path) => {
    const code = findChromeIssue(getIssues(), path);

    return code ? t.get(`site.navigation.error.${code}`) : '';
  });
}

export function getChromeIssuesContext(): ChromeErrorLookup {
  return getContext<ChromeErrorLookup>(CHROME_ISSUES_CONTEXT_KEY);
}
