import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { LocalDatabase } from '../src/main/storage/database';
import {
  ALL_MASTER_UNITS,
  MASTER_GUIDE_DOMAINS,
  computeMasterGuideStats,
  findMasterUnit,
  renderMasterGuideMarkdown,
} from '../src/shared/masterGuideData';

const tempDirs: string[] = [];

afterEach(() => {
  for (const d of tempDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

describe('Master Guide Dataset & Helpers', () => {
  it('has unique domain/unit/question IDs and complete causal backbones', () => {
    expect(MASTER_GUIDE_DOMAINS.length).toBeGreaterThanOrEqual(16);
    expect(ALL_MASTER_UNITS.length).toBeGreaterThanOrEqual(37);

    const domainIds = new Set<string>();
    const unitIds = new Set<string>();
    const questionIds = new Set<string>();

    for (const domain of MASTER_GUIDE_DOMAINS) {
      expect(domainIds.has(domain.id)).toBe(false);
      domainIds.add(domain.id);
      expect(domain.units.length).toBeGreaterThan(0);

      for (const unit of domain.units) {
        expect(unitIds.has(unit.id)).toBe(false);
        unitIds.add(unit.id);
        expect(unit.domainId).toBe(domain.id);
        expect(unit.battlefield).toBe(domain.battlefield);
        expect(unit.masterQuestion.trim().length).toBeGreaterThan(10);
        expect(unit.backbone.length).toBeGreaterThanOrEqual(3);
        expect(unit.questions.length).toBeGreaterThanOrEqual(2);

        for (const q of unit.questions) {
          expect(questionIds.has(q.id)).toBe(false);
          questionIds.add(q.id);
          expect(q.text.trim().length).toBeGreaterThan(2);
        }
      }
    }
  });

  it('computes accurate global and battlefield stats and exports progress markdown', () => {
    const u1 = ALL_MASTER_UNITS[0];
    const u2 = ALL_MASTER_UNITS[1];
    const stats = computeMasterGuideStats({
      [u1.id]: {
        unitId: u1.id,
        status: 'done',
        checkedQuestionIds: u1.questions.map((q) => q.id),
        starred: true,
        note: '注意覆盖索引与回表成本对比',
        updatedAt: '2026-12-12T10:00:00Z',
      },
      [u2.id]: {
        unitId: u2.id,
        status: 'reading',
        checkedQuestionIds: [u2.questions[0].id],
        starred: false,
        note: '',
        updatedAt: '2026-12-12T10:05:00Z',
      },
    });

    expect(stats.totalUnits).toBe(ALL_MASTER_UNITS.length);
    expect(stats.doneUnits).toBe(1);
    expect(stats.readingUnits).toBe(1);
    expect(stats.unreadUnits).toBe(ALL_MASTER_UNITS.length - 2);
    expect(stats.checkedQuestions).toBe(u1.questions.length + 1);
    expect(stats.overallPercent).toBeGreaterThan(0);

    const md = renderMasterGuideMarkdown({
      [u1.id]: {
        unitId: u1.id,
        status: 'done',
        checkedQuestionIds: u1.questions.map((q) => q.id),
        starred: true,
        note: '注意覆盖索引与回表成本对比',
        updatedAt: '2026-12-12T10:00:00Z',
      },
    });
    expect(md).toContain(`[已掌握]`);
    expect(md).toContain(`- [x] ${u1.questions[0].text}`);
    expect(md).toContain(`注意覆盖索引与回表成本对比`);
  });
});

describe('LocalDatabase master_guide_progress persistence', () => {
  it('syncs checkboxes <-> status and persists notes & stars across DB reload', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mj-master-'));
    tempDirs.push(dir);
    const dbPath = path.join(dir, 'test.db');
    const outDir = path.join(dir, 'notes');

    const unit = findMasterUnit('mysql__1_1');
    expect(unit).toBeTruthy();
    const qIds = unit!.questions.map((q) => q.id);

    const db1 = new LocalDatabase(dbPath, outDir);
    await db1.init();

    // Checking 1 question -> status automatically becomes 'reading'
    const p1 = db1.updateMasterProgress(unit!.id, {
      checkedQuestionIds: [qIds[0]],
      starred: true,
      note: '背熟 B+ 树三层高度计算',
    });
    expect(p1.status).toBe('reading');
    expect(p1.checkedQuestionIds).toEqual([qIds[0]]);
    expect(p1.starred).toBe(true);
    expect(p1.note).toBe('背熟 B+ 树三层高度计算');

    // Checking all questions -> status automatically becomes 'done'
    const p2 = db1.updateMasterProgress(unit!.id, { checkedQuestionIds: qIds });
    expect(p2.status).toBe('done');
    expect(p2.checkedQuestionIds.length).toBe(qIds.length);
    expect(p2.starred).toBe(true);
    expect(p2.note).toBe('背熟 B+ 树三层高度计算');

    // Setting status='done' on another unit auto-checks all its questions
    const agentUnit = findMasterUnit('agent-arch__11_1')!;
    const pAgent = db1.updateMasterProgress(agentUnit.id, { status: 'done' });
    expect(pAgent.status).toBe('done');
    expect(pAgent.checkedQuestionIds).toEqual(agentUnit.questions.map((q) => q.id));

    // Setting status='unread' clears checkedQuestionIds
    const pReset = db1.updateMasterProgress(agentUnit.id, { status: 'unread' });
    expect(pReset.status).toBe('unread');
    expect(pReset.checkedQuestionIds).toEqual([]);

    db1.close();

    // Reload from disk and verify persistence
    const db2 = new LocalDatabase(dbPath, outDir);
    await db2.init();
    const loaded = db2.getAllMasterProgress();
    expect(loaded[unit!.id].status).toBe('done');
    expect(loaded[unit!.id].starred).toBe(true);
    expect(loaded[unit!.id].note).toBe('背熟 B+ 树三层高度计算');
    expect(loaded[unit!.id].checkedQuestionIds.length).toBe(qIds.length);
    expect(loaded[agentUnit.id].status).toBe('unread');
    db2.close();
  });
});
