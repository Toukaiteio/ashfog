/** 奥兰历：每年365日，开局第一天为第一年9月1日；与现实时间无关。 */
export const MINUTES_PER_DAY = 1440;
export const DAYS_PER_YEAR = 365;
export const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;
const OPENING_DAY_OF_YEAR = 243;

export interface CalendarDate {
  year: number;
  month: number;
  day: number;
  gameDay: number;
  dayOfYear: number;
}

export function calendarDate(time: number): CalendarDate {
  const elapsed = Math.max(0, Math.floor((Number.isFinite(time) ? time : 0) / MINUTES_PER_DAY));
  const ordinal = OPENING_DAY_OF_YEAR + elapsed;
  let remaining = ordinal % DAYS_PER_YEAR;
  let month = 0;
  while (remaining >= MONTH_DAYS[month]) remaining -= MONTH_DAYS[month++];
  return { year: Math.floor(ordinal / DAYS_PER_YEAR) + 1, month: month + 1, day: remaining + 1,
    gameDay: elapsed + 1, dayOfYear: ordinal % DAYS_PER_YEAR + 1 };
}

/** 从历法日期计算游戏内分钟数，供节日排期使用，不读取操作系统时钟。 */
export function calendarTime(year: number, month: number, day: number): number {
  if (!Number.isSafeInteger(year) || year < 1 || !Number.isInteger(month) || month < 1 || month > 12
    || !Number.isInteger(day) || day < 1 || day > MONTH_DAYS[month - 1]) throw new RangeError('无效的奥兰历日期');
  const ordinal = MONTH_DAYS.slice(0, month - 1).reduce<number>((sum, days) => sum + days, 0) + day - 1;
  return ((year - 1) * DAYS_PER_YEAR + ordinal - OPENING_DAY_OF_YEAR) * MINUTES_PER_DAY;
}
