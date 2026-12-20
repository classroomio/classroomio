import type { Formatters } from '@/feature/i18n/helpers/use-formatters';
import type { Translator } from '@/feature/i18n/helpers/translate';
import type { en } from '@/feature/live-class/translations/en';
import type { LiveClass } from '@/feature/live-class/types/live-class';

type LiveClassTranslator = Translator<typeof en>;

/** "Today", "Tomorrow" or the short date for a day, in the app language. */
export function liveClassDay(date: Date, t: LiveClassTranslator, format: Formatters, now = new Date()) {
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  if (date.toDateString() === now.toDateString()) return t('today');
  if (date.toDateString() === tomorrow.toDateString()) return t('tomorrow');

  return new Intl.DateTimeFormat(format.locale, { weekday: 'short', day: 'numeric', month: 'short' }).format(date);
}

function daysBetween(from: Date, to: Date) {
  const fromDay = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const toDay = new Date(to.getFullYear(), to.getMonth(), to.getDate());

  return Math.round((toDay.getTime() - fromDay.getTime()) / 86_400_000);
}

function capitalize(text: string, locale: string) {
  return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
}

/** A schedule day heading: "Today", "Tomorrow", a weekday this week, "Next Tuesday", then a short date. */
export function scheduleDayHeading(date: Date, t: LiveClassTranslator, format: Formatters, now = new Date()) {
  const days = daysBetween(now, date);
  if (days <= 1) return liveClassDay(date, t, format, now);

  const weekday = new Intl.DateTimeFormat(format.locale, { weekday: 'long' }).format(date);
  if (days < 7) return capitalize(weekday, format.locale);
  if (days < 14) return capitalize(t('nextWeekday', { day: weekday }), format.locale);

  return liveClassDay(date, t, format, now);
}

/** "Today · 2:00 PM" for the start of a live class. */
export function liveClassWhen(startsAt: Date, t: LiveClassTranslator, format: Formatters) {
  return t('dayAtTime', { day: liveClassDay(startsAt, t, format), time: format.time(startsAt) });
}

/** The host and length of a live class, falling back to its course title. */
export function liveClassDetail(liveClass: LiveClass, t: LiveClassTranslator) {
  const lead = liveClass.hostName ?? liveClass.course.title;
  if (!liveClass.durationMinutes) return lead;

  return t('detailWithLength', { lead, minutes: liveClass.durationMinutes });
}
