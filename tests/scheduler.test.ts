import { describe, expect, it } from 'vitest';
import {
  getNextRunDescription,
  shouldTriggerDailyRun,
} from '../src/main/scheduler/dailyScheduler';

describe('dailyScheduler', () => {
  it('triggers once per day at or after configured time', () => {
    const settings = {
      dailyScheduleEnabled: true,
      dailyScheduleTime: '21:30',
      catchUpOnStartup: true,
    };

    const beforeTime = new Date(2026, 11, 10, 21, 15, 0);
    expect(
      shouldTriggerDailyRun({ now: beforeTime, settings, lastRunDate: '2026-12-09' })
    ).toBe(false);

    const atTime = new Date(2026, 11, 10, 21, 30, 0);
    expect(
      shouldTriggerDailyRun({ now: atTime, settings, lastRunDate: '2026-12-09' })
    ).toBe(true);

    // Already ran today -> must NOT run a second time
    expect(
      shouldTriggerDailyRun({ now: atTime, settings, lastRunDate: '2026-12-10' })
    ).toBe(false);
  });

  it('supports startup catch-up when missed previous day', () => {
    const settings = {
      dailyScheduleEnabled: true,
      dailyScheduleTime: '21:30',
      catchUpOnStartup: true,
    };
    const morning = new Date(2026, 11, 10, 9, 0, 0);
    expect(
      shouldTriggerDailyRun({
        now: morning,
        settings,
        lastRunDate: '2026-12-08',
        isStartupCheck: true,
      })
    ).toBe(true);

    expect(
      getNextRunDescription(settings, '2026-12-09', morning)
    ).toBe('今日 21:30');

    expect(
      getNextRunDescription(settings, '2026-12-10', morning)
    ).toBe('明日 21:30');
  });
});
