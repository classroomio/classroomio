import type { TCourseLevel } from '@cio/utils/constants/course-level';

import type { en } from '@/feature/course/translations/en';
import type { Translator } from '@/feature/i18n/helpers/translate';

const LEVEL_KEYS = {
  beginner: 'levelBeginner',
  intermediate: 'levelIntermediate',
  advanced: 'levelAdvanced'
} as const satisfies Record<TCourseLevel, keyof typeof en>;

export function levelLabel(level: string | null | undefined, t: Translator<typeof en>) {
  return level && level in LEVEL_KEYS ? t(LEVEL_KEYS[level as TCourseLevel]) : null;
}

/** A course length as "45 min", "2h" or "2h 10m" in the app language. */
export function durationLabel(minutes: number | null | undefined, t: Translator<typeof en>, locale: string) {
  if (!minutes || minutes <= 0) return null;

  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const rounded = Math.round(minutes);
  if (rounded < 60) return t('durationMinutesShort', { minutes: number.format(rounded) });

  const hours = number.format(Math.floor(rounded / 60));
  const remainder = rounded % 60;
  if (remainder === 0) return t('durationHoursShort', { hours });

  return t('durationHoursMinutesShort', { hours, minutes: number.format(remainder) });
}
