import type { LoginActivityDay } from '@/feature/admin/types/admin';

const DAYS_IN_WEEK = 7;

/** Orders day-of-week login counts (Sunday first) into the last seven days, ending with `today`. */
export function loginWeek(rows: LoginActivityDay[], today = new Date()) {
  return Array.from({ length: DAYS_IN_WEEK }, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (DAYS_IN_WEEK - 1 - index));

    return { date, count: rows[date.getDay()]?.count ?? 0, isToday: index === DAYS_IN_WEEK - 1 };
  });
}
