import type { TLocale } from '@cio/db/types';

export const LANGUAGE: Record<TLocale, string> = {
  da: 'Danish',
  de: 'German',
  en: 'English',
  es: 'Spanish',
  fr: 'French',
  hi: 'Hindi',
  it: 'Italian',
  ja: 'Japanese',
  pl: 'Polish',
  pt: 'Portuguese',
  ru: 'Russian',
  tr: 'Turkish',
  vi: 'Vietnamese',
  ar: 'Arabic',
  bn: 'Bengali',
  fa: 'Persian',
  id: 'Indonesian',
  ko: 'Korean',
  nl: 'Dutch',
  sk: 'Slovak',
  th: 'Thai',
  uk: 'Ukrainian',
  zh: 'Chinese'
};

export const RTL_LOCALES: readonly string[] = ['ar', 'fa'];

export const LANGUAGES = Object.keys(LANGUAGE).map((lang) => ({
  id: lang,
  text: LANGUAGE[lang]
}));
