import { describe, expect, it } from 'vitest';
import {
  isDateBefore,
  isDateInRange,
  parseFlexibleDate,
  subtractDaysYmd,
} from '../src/shared/dateRange';

describe('dateRange helpers', () => {
  const fixedNow = new Date(2026, 11, 10, 14, 30, 0); // 2026-12-10

  it('parses Chinese relative dates, MM-DD, YYYY-MM-DD, and epoch timestamps', () => {
    expect(parseFlexibleDate('刚刚', fixedNow)).toBe('2026-12-10');
    expect(parseFlexibleDate('3小时前', fixedNow)).toBe('2026-12-10');
    expect(parseFlexibleDate('昨天 18:20', fixedNow)).toBe('2026-12-09');
    expect(parseFlexibleDate('5天前', fixedNow)).toBe('2026-12-05');
    expect(parseFlexibleDate('2周前', fixedNow)).toBe('2026-11-26');
    expect(parseFlexibleDate('1个月前', fixedNow)).toBe('2026-11-10');
    expect(parseFlexibleDate('11-28', fixedNow)).toBe('2026-11-28');
    // Future MM-DD relative to Dec 10? e.g. 12-25 -> must roll back to previous year
    expect(parseFlexibleDate('12-25', fixedNow)).toBe('2025-12-25');
    expect(parseFlexibleDate('2026年11月5日', fixedNow)).toBe('2026-11-05');
    expect(parseFlexibleDate(new Date(2026, 10, 15, 12, 0, 0).getTime(), fixedNow)).toBe('2026-11-15');
  });

  it('checks date ranges inclusively and preserves unknown dates', () => {
    expect(isDateInRange('2026-12-01', '2026-12-01', '2026-12-10')).toBe(true);
    expect(isDateInRange('2026-12-10', '2026-12-01', '2026-12-10')).toBe(true);
    expect(isDateInRange('2026-11-30', '2026-12-01', '2026-12-10')).toBe(false);
    expect(isDateInRange('2026-12-11', '2026-12-01', '2026-12-10')).toBe(false);
    expect(isDateInRange(null, '2026-12-01', '2026-12-10')).toBe(true);
    expect(isDateBefore('2026-11-30', '2026-12-01')).toBe(true);
    expect(subtractDaysYmd(7, fixedNow)).toBe('2026-12-03');
  });
});
