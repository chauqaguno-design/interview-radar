import { describe, expect, it } from 'vitest';
import {
  extractHashtagsFromText,
  normalizeXhsExploreUrl,
  pickXhsTimeFilter,
  shouldDownloadXhsImages,
} from '../src/main/connectors/xiaohongshu';

describe('xiaohongshu helpers', () => {
  it('picks native XHS time filter window accurately', () => {
    const now = new Date('2026-12-10T16:00:00');
    expect(pickXhsTimeFilter(undefined, undefined, now)).toBe('一周内');
    expect(pickXhsTimeFilter('2026-12-10', '2026-12-10', now)).toBe('一天内');
    expect(pickXhsTimeFilter('2026-12-03', '2026-12-10', now)).toBe('一周内');
    expect(pickXhsTimeFilter('2026-11-10', '2026-12-10', now)).toBe('半年内');
    expect(pickXhsTimeFilter('2025-01-01', '2026-12-10', now)).toBeNull();
  });

  it('gates XHS OCR image downloads smartly to avoid slow OCR on text-complete notes', () => {
    // Short text -> MUST OCR
    expect(shouldDownloadXhsImages('京东一面凉经，题目在图里', 3)).toBe(true);
    // Long text + only 1 decorative cover image -> skip OCR, use fast 5-post batch text
    expect(shouldDownloadXhsImages('a'.repeat(350), 1)).toBe(false);
    // Medium text + multi-slide images -> OCR slides too
    expect(shouldDownloadXhsImages('a'.repeat(380), 4)).toBe(true);
    // Long text that explicitly says "看图" -> still OCR
    expect(shouldDownloadXhsImages('a'.repeat(400) + '，详细手撕代码见图2', 1)).toBe(true);
    // Very long text (800+ chars) with decorative images -> text already complete
    expect(shouldDownloadXhsImages('a'.repeat(850), 3)).toBe(false);
    // Zero images -> never download
    expect(shouldDownloadXhsImages('short', 0)).toBe(false);
  });

  it('normalizes search_result note URLs with empty xsec_source into valid explore URLs', () => {
    const raw =
      'https://www.xiaohongshu.com/search_result/6b127b44000000001203cf60?xsec_token=ABWEe6C&xsec_source=';
    expect(normalizeXhsExploreUrl(raw)).toBe(
      'https://www.xiaohongshu.com/explore/6b127b44000000001203cf60?xsec_token=ABWEe6C&xsec_source=pc_search'
    );
  });

  it('strips [话题] suffix from XHS hashtags', () => {
    expect(extractHashtagsFromText('阿里一面 #Java面经[话题]# #Agent开发[话题]#')).toEqual([
      'Java面经',
      'Agent开发',
    ]);
  });
});
