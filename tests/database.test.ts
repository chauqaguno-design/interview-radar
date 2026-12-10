import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { LocalDatabase } from '../src/main/storage/database';
import type { InterviewRecord } from '../src/shared/types';

const tempDirs: string[] = [];

afterEach(() => {
  for (const d of tempDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

function makeRecord(overrides: Partial<InterviewRecord> = {}): InterviewRecord {
  return {
    id: 'rec-1',
    platform: 'nowcoder',
    postId: 'feed_1001',
    sourceUrl: 'https://www.nowcoder.com/feed/main/detail/1001',
    title: '阿里巴巴 · Java后端开发（一面）',
    rawTitle: '阿里Java秋招一面',
    category: '秋招',
    track: 'Java后端',
    secondaryTracks: [],
    company: '阿里巴巴',
    department: '淘天',
    role: 'Java后端开发',
    round: '一面',
    publishDate: '2026-12-10',
    createdAt: new Date().toISOString(),
    tags: ['JVM', 'Redis'],
    baguCount: 6,
    codingCount: 1,
    projectCount: 2,
    filePath: 'C:/tmp/test.md',
    organizerMode: 'llm',
    starred: false,
    reviewed: false,
    studyStatus: 'unread',
    completionPercent: 0,
    checkedQuestions: [],
    structured: {
      isValidInterview: true,
      category: '秋招',
      track: 'Java后端',
      secondaryTracks: [],
      company: '阿里巴巴',
      department: '淘天',
      role: 'Java后端开发',
      round: '一面',
      publishDate: '2026-12-10',
      tags: ['JVM', 'Redis'],
      baguSections: [{ domain: 'JVM虚拟机', questions: ['G1 收集器的回收过程？'] }],
      algorithms: ['LRU 缓存'],
      scenarios: [],
      projectQuestions: ['实习项目中的对账细节'],
      notes: [],
    },
    ...overrides,
  };
}

describe('LocalDatabase (sql.js)', () => {
  it('persists settings, seen posts deduplication, and interviews across restarts', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mj-db-'));
    tempDirs.push(dir);
    const dbPath = path.join(dir, 'test.db');
    const outDir = path.join(dir, 'notes');

    const db1 = new LocalDatabase(dbPath, outDir);
    await db1.init();

    db1.saveSettings({ projectPolicy: 'strip', dailyScheduleTime: '22:00' });
    db1.markPostSeen('nowcoder', 'feed_1001', 'saved');
    db1.upsertInterview(makeRecord());
    db1.upsertInterview(
      makeRecord({
        id: 'rec-2',
        platform: 'xiaohongshu',
        postId: 'xhs_2002',
        category: '实习',
        track: 'Agent开发',
        company: '月之暗面',
        publishDate: '2026-11-20',
        title: '月之暗面 · AI Agent开发（二面）',
      })
    );
    db1.saveCrawlRun({
      id: 'run-range-1',
      trigger: 'range-explore',
      startedAt: '2026-12-10T10:00:00Z',
      finishedAt: '2026-12-10T10:02:00Z',
      status: 'success',
      scannedCount: 12,
      duplicateCount: 2,
      filteredCount: 4,
      savedCount: 6,
      warnings: [],
      rangeLabel: '2026-11-10 ~ 2026-12-10',
    });
    db1.close();

    // Reopen from disk
    const db2 = new LocalDatabase(dbPath, outDir);
    await db2.init();

    expect(db2.getSettings().projectPolicy).toBe('strip');
    expect(db2.getSettings().dailyScheduleTime).toBe('22:00');
    expect(db2.hasSeenPost('nowcoder', 'feed_1001')).toBe(true);
    expect(db2.hasSeenPost('nowcoder', 'feed_9999')).toBe(false);

    const agentOnly = db2.listInterviews({ track: 'Agent开发' });
    expect(agentOnly.length).toBe(1);
    expect(agentOnly[0].company).toBe('月之暗面');

    const decOnly = db2.listInterviews({ dateFrom: '2026-12-01', dateTo: '2026-12-10' });
    expect(decOnly.length).toBe(1);
    expect(decOnly[0].id).toBe('rec-1');

    const novOnly = db2.listInterviews({ dateFrom: '2026-11-01', dateTo: '2026-11-30' });
    expect(novOnly.length).toBe(1);
    expect(novOnly[0].id).toBe('rec-2');

    const runs = db2.listCrawlRuns(5);
    expect(runs[0].rangeLabel).toBe('2026-11-10 ~ 2026-12-10');

    const autumnOnly = db2.listInterviews({ category: '秋招' });
    expect(autumnOnly.length).toBe(1);

    const toggled = db2.toggleInterviewFlag('rec-1', 'reviewed');
    expect(toggled?.reviewed).toBe(true);
    expect(toggled?.studyStatus).toBe('done');
    expect(toggled?.completionPercent).toBe(100);

    // Test manual completion percent & checklist syncing
    const partial = db2.updateInterviewProgress('rec-2', {
      checkedQuestions: ['bagu:0:0', 'bagu:0:1', 'algo:0'],
    });
    expect(partial?.studyStatus).toBe('reading');
    expect(partial?.completionPercent).toBe(43); // 3 / (6 + 1)

    const manual75 = db2.updateInterviewProgress('rec-2', { completionPercent: 75 });
    expect(manual75?.studyStatus).toBe('reading');
    expect(manual75?.completionPercent).toBe(75);

    const readingOnly = db2.listInterviews({ studyStatus: 'reading' });
    expect(readingOnly.length).toBe(1);
    expect(readingOnly[0].id).toBe('rec-2');

    const resetUnread = db2.updateInterviewProgress('rec-2', { studyStatus: 'unread' });
    expect(resetUnread?.completionPercent).toBe(0);
    expect(resetUnread?.checkedQuestions).toEqual([]);

    const stats = db2.getLibraryStats();
    expect(stats.total).toBe(2);
    expect(stats.internship).toBe(1);
    expect(stats.autumn).toBe(1);
    expect(stats.javaTrack).toBe(1);
    expect(stats.agentTrack).toBe(1);

    db2.close();
  });
});
