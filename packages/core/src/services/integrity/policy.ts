import {
  INTEGRITY_DEFAULT_MIN_MATCH_WORDS,
  INTEGRITY_DEFAULT_RETENTION_MONTHS,
  type TIntegrityCorpusScope,
  type TIntegrityStudentVisibility
} from '@cio/utils/validation/integrity';
import type { TIntegrityExerciseSettings, TIntegrityOrgSettings } from '@cio/db/types';

export type TIntegrityOrgPolicy = {
  enabled: boolean;
  defaultOn: boolean;
  studentVisibility: TIntegrityStudentVisibility;
  corpusScope: TIntegrityCorpusScope;
  indexSubmissions: boolean;
  retentionMonths: number;
  minMatchWords: number;
  excludeQuotes: boolean;
  excludeBibliography: boolean;
  paraphraseEnabled: boolean;
  webSourcesEnabled: boolean;
  processEvidenceEnabled: boolean;
};

export type TIntegrityExercisePolicy = {
  enabled: boolean;
  studentVisibility: TIntegrityStudentVisibility;
  indexSubmissions: boolean;
  referenceText: string | null;
  webSourcesEnabled: boolean;
  processEvidenceEnabled: boolean;
};

export const DEFAULT_INTEGRITY_ORG_POLICY: TIntegrityOrgPolicy = {
  enabled: false,
  defaultOn: true,
  studentVisibility: 'hidden',
  corpusScope: 'exercise_lineage',
  indexSubmissions: true,
  retentionMonths: INTEGRITY_DEFAULT_RETENTION_MONTHS,
  minMatchWords: INTEGRITY_DEFAULT_MIN_MATCH_WORDS,
  excludeQuotes: true,
  excludeBibliography: true,
  paraphraseEnabled: true,
  webSourcesEnabled: false,
  processEvidenceEnabled: false
};

export function resolveIntegrityOrgPolicy(settings: TIntegrityOrgSettings | null): TIntegrityOrgPolicy {
  if (!settings) return DEFAULT_INTEGRITY_ORG_POLICY;

  return {
    enabled: settings.enabled,
    defaultOn: settings.defaultOn,
    studentVisibility: settings.studentVisibility as TIntegrityStudentVisibility,
    corpusScope: settings.corpusScope as TIntegrityCorpusScope,
    indexSubmissions: settings.indexSubmissions,
    retentionMonths: settings.retentionMonths,
    minMatchWords: settings.minMatchWords,
    excludeQuotes: settings.excludeQuotes,
    excludeBibliography: settings.excludeBibliography,
    paraphraseEnabled: settings.paraphraseEnabled,
    webSourcesEnabled: settings.webSourcesEnabled,
    processEvidenceEnabled: settings.processEvidenceEnabled
  };
}

/**
 * Applies an exercise's overrides to its organization's policy. An exercise is checked only when the
 * organization has Originality on and the exercise is on (its own toggle, or the organization default).
 * Web sources need the organization switch; an exercise can only turn them off. Writing-process evidence
 * is recorded only when the organization allows it and the exercise opts in.
 */
export function resolveIntegrityExercisePolicy(
  orgPolicy: TIntegrityOrgPolicy,
  settings: TIntegrityExerciseSettings | null
): TIntegrityExercisePolicy {
  const exerciseEnabled = settings?.enabled ?? orgPolicy.defaultOn;

  return {
    enabled: orgPolicy.enabled && exerciseEnabled,
    studentVisibility:
      (settings?.studentVisibility as TIntegrityStudentVisibility | null) ?? orgPolicy.studentVisibility,
    indexSubmissions: settings?.indexSubmissions ?? orgPolicy.indexSubmissions,
    referenceText: settings?.referenceText ?? null,
    webSourcesEnabled: orgPolicy.webSourcesEnabled && (settings?.webSourcesEnabled ?? true),
    processEvidenceEnabled:
      orgPolicy.enabled && orgPolicy.processEvidenceEnabled && (settings?.processEvidenceEnabled ?? false)
  };
}
