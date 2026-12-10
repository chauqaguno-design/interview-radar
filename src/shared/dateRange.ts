export function formatLocalYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function subtractDaysYmd(days: number, now = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  d.setDate(d.getDate() - Math.max(0, days));
  return formatLocalYmd(d);
}

/**
 * Parses epoch timestamps, YYYY-MM-DD, MM-DD, and Chinese relative dates
 * ("刚刚", "3小时前", "昨天", "5天前", "2周前", "1个月前", "2026年11月8日")
 * into normalized YYYY-MM-DD string, or null if unrecognizable.
 */
export function parseFlexibleDate(raw: unknown, now = new Date()): string | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 1_000_000_000) {
    const ms = raw > 1_000_000_000_000 ? raw : raw * 1000;
    return formatLocalYmd(new Date(ms));
  }
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s) return null;

  // Numeric timestamp string
  if (/^\d{10,13}$/.test(s)) {
    const num = Number(s);
    const ms = num > 1_000_000_000_000 ? num : num * 1000;
    return formatLocalYmd(new Date(ms));
  }

  // Full YYYY-MM-DD / YYYY/MM/DD / YYYY.MM.DD
  const full = s.match(/(20\d{2})[-/.年](\d{1,2})[-/.月](\d{1,2})/);
  if (full) {
    const y = Number(full[1]);
    const m = String(Number(full[2])).padStart(2, '0');
    const d = String(Number(full[3])).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  // Relative Chinese dates
  if (/刚刚|分钟前|小时前|今天|今日/.test(s)) {
    return formatLocalYmd(now);
  }
  if (/昨天|昨日/.test(s)) {
    return subtractDaysYmd(1, now);
  }
  if (/前天/.test(s)) {
    return subtractDaysYmd(2, now);
  }
  const daysAgo = s.match(/(\d+)\s*天前/);
  if (daysAgo) {
    return subtractDaysYmd(Number(daysAgo[1]), now);
  }
  const weeksAgo = s.match(/(\d+)\s*周前/);
  if (weeksAgo) {
    return subtractDaysYmd(Number(weeksAgo[1]) * 7, now);
  }
  const monthsAgo = s.match(/(\d+)\s*个?月前/);
  if (monthsAgo) {
    return subtractDaysYmd(Number(monthsAgo[1]) * 30, now);
  }

  // Partial MM-DD (common on Xiaohongshu / NowCoder within current year)
  const md = s.match(/(?:^|\D)(\d{1,2})[-/.月](\d{1,2})(?:\D|$)/);
  if (md) {
    const month = Number(md[1]);
    const day = Number(md[2]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      let year = now.getFullYear();
      const candidate = new Date(year, month - 1, day);
      const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      if (candidate > todayEnd) {
        year -= 1;
      }
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  return null;
}

export function isDateInRange(
  dateYmd: string | null | undefined,
  startDate?: string,
  endDate?: string
): boolean {
  if (!dateYmd || !/^\d{4}-\d{2}-\d{2}$/.test(dateYmd)) {
    return true; // Do not silently discard if a platform hides publish date
  }
  if (startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate) && dateYmd < startDate) {
    return false;
  }
  if (endDate && /^\d{4}-\d{2}-\d{2}$/.test(endDate) && dateYmd > endDate) {
    return false;
  }
  return true;
}

export function isDateBefore(dateYmd: string | null | undefined, startDate?: string): boolean {
  if (!dateYmd || !startDate) return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateYmd) || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
    return false;
  }
  return dateYmd < startDate;
}
