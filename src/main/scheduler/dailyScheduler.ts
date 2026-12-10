import type { AppSettings } from '../../shared/types';

export function formatLocalDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDailyMinutes(hhmm: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return 21 * 60 + 30;
  const h = Math.min(23, Math.max(0, Number(match[1])));
  const m = Math.min(59, Math.max(0, Number(match[2])));
  return h * 60 + m;
}

export function shouldTriggerDailyRun(params: {
  now: Date;
  settings: Pick<AppSettings, 'dailyScheduleEnabled' | 'dailyScheduleTime' | 'catchUpOnStartup'>;
  lastRunDate: string | null;
  isStartupCheck?: boolean;
}): boolean {
  if (!params.settings.dailyScheduleEnabled) return false;
  const today = formatLocalDate(params.now);
  if (params.lastRunDate === today) return false;

  const currentMinutes = params.now.getHours() * 60 + params.now.getMinutes();
  const targetMinutes = parseDailyMinutes(params.settings.dailyScheduleTime);

  if (params.isStartupCheck) {
    if (!params.settings.catchUpOnStartup) return false;
    // Catch up if today's scheduled time already passed, OR if we missed yesterday entirely
    return currentMinutes >= targetMinutes || (params.lastRunDate !== null && params.lastRunDate < today);
  }

  return currentMinutes >= targetMinutes;
}

export function getNextRunDescription(
  settings: Pick<AppSettings, 'dailyScheduleEnabled' | 'dailyScheduleTime'>,
  lastRunDate: string | null,
  now = new Date()
): string {
  if (!settings.dailyScheduleEnabled) {
    return '已暂停自动定时（可随时手动同步）';
  }
  const today = formatLocalDate(now);
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const targetMinutes = parseDailyMinutes(settings.dailyScheduleTime);

  if (lastRunDate === today || currentMinutes >= targetMinutes) {
    return `明日 ${settings.dailyScheduleTime}`;
  }
  return `今日 ${settings.dailyScheduleTime}`;
}

export class DailyScheduler {
  private timer: NodeJS.Timeout | null = null;
  private startupTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly getSettings: () => AppSettings,
    private readonly getLastRunDate: () => string | null,
    private readonly isSyncRunning: () => boolean,
    private readonly onTriggerSync: () => Promise<void>
  ) {}

  start(): void {
    this.stop();
    // Startup check after 18s so UI settles cleanly first
    this.startupTimer = setTimeout(() => {
      void this.check(true);
    }, 18_000);

    // Lightweight 60-second clock tick
    this.timer = setInterval(() => {
      void this.check(false);
    }, 60_000);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.startupTimer) {
      clearTimeout(this.startupTimer);
      this.startupTimer = null;
    }
  }

  private async check(isStartupCheck: boolean): Promise<void> {
    if (this.isSyncRunning()) return;
    const settings = this.getSettings();
    const lastRunDate = this.getLastRunDate();
    if (shouldTriggerDailyRun({ now: new Date(), settings, lastRunDate, isStartupCheck })) {
      try {
        await this.onTriggerSync();
      } catch (err) {
        console.error('[DailyScheduler] Scheduled sync failed:', err);
      }
    }
  }
}
