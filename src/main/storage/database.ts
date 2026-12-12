import fs from 'node:fs';
import path from 'node:path';
import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js';
import type {
  AppSettings,
  CrawlRunSummary,
  InterviewProgressPatch,
  InterviewRecord,
  LibraryFilter,
  LibraryStats,
  MasterGuideProgressPatch,
  MasterUnitProgress,
  Platform,
  StructuredInterview,
  StudyStatus,
} from '../../shared/types';
import { createDefaultSettings } from '../../shared/defaults';
import { findMasterUnit } from '../../shared/masterGuideData';

let sqlModulePromise: Promise<SqlJsStatic> | null = null;

function resolveSqlWasmPath(): string {
  const candidates = [
    path.resolve(__dirname, '../node_modules/sql.js/dist/sql-wasm.wasm'),
    path.resolve(process.cwd(), 'node_modules/sql.js/dist/sql-wasm.wasm'),
    path.resolve(__dirname, '../../node_modules/sql.js/dist/sql-wasm.wasm'),
  ];
  if (process.resourcesPath) {
    candidates.push(
      path.join(process.resourcesPath, 'app.asar', 'node_modules/sql.js/dist/sql-wasm.wasm'),
      path.join(process.resourcesPath, 'app', 'node_modules/sql.js/dist/sql-wasm.wasm')
    );
  }
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error(`未找到 sql-wasm.wasm，已检查路径：${candidates.join(', ')}`);
}

async function getSqlModule(): Promise<SqlJsStatic> {
  if (!sqlModulePromise) {
    sqlModulePromise = (async () => {
      const wasmPath = resolveSqlWasmPath();
      const wasmBinary = fs.readFileSync(wasmPath);
      return initSqlJs({ wasmBinary });
    })();
  }
  return sqlModulePromise;
}

export class LocalDatabase {
  private db!: Database;
  private readonly dbPath: string;
  private readonly defaultOutputDir: string;

  constructor(dbPath: string, defaultOutputDir: string) {
    this.dbPath = dbPath;
    this.defaultOutputDir = defaultOutputDir;
  }

  async init(): Promise<void> {
    const SQL = await getSqlModule();
    fs.mkdirSync(path.dirname(this.dbPath), { recursive: true });
    if (fs.existsSync(this.dbPath)) {
      const fileData = fs.readFileSync(this.dbPath);
      this.db = new SQL.Database(fileData);
    } else {
      this.db = new SQL.Database();
    }
    this.migrate();
    this.persist();
  }

  private migrate(): void {
    this.db.run(`
      CREATE TABLE IF NOT EXISTS kv_store (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS seen_posts (
        platform TEXT NOT NULL,
        post_id TEXT NOT NULL,
        status TEXT NOT NULL,
        reason TEXT DEFAULT '',
        seen_at TEXT NOT NULL,
        PRIMARY KEY (platform, post_id)
      );

      CREATE TABLE IF NOT EXISTS interviews (
        id TEXT PRIMARY KEY,
        platform TEXT NOT NULL,
        post_id TEXT NOT NULL,
        source_url TEXT NOT NULL,
        title TEXT NOT NULL,
        raw_title TEXT NOT NULL,
        category TEXT NOT NULL,
        track TEXT NOT NULL,
        secondary_tracks_json TEXT NOT NULL DEFAULT '[]',
        company TEXT NOT NULL,
        department TEXT NOT NULL DEFAULT '',
        role TEXT NOT NULL,
        round TEXT NOT NULL,
        publish_date TEXT NOT NULL,
        created_at TEXT NOT NULL,
        tags_json TEXT NOT NULL DEFAULT '[]',
        bagu_count INTEGER NOT NULL DEFAULT 0,
        coding_count INTEGER NOT NULL DEFAULT 0,
        project_count INTEGER NOT NULL DEFAULT 0,
        file_path TEXT NOT NULL,
        organizer_mode TEXT NOT NULL DEFAULT 'llm',
        structured_json TEXT NOT NULL,
        starred INTEGER NOT NULL DEFAULT 0,
        reviewed INTEGER NOT NULL DEFAULT 0,
        study_status TEXT NOT NULL DEFAULT 'unread',
        completion_percent INTEGER NOT NULL DEFAULT 0,
        checked_questions_json TEXT NOT NULL DEFAULT '[]'
      );

      CREATE INDEX IF NOT EXISTS idx_interviews_cat_track ON interviews(category, track);
      CREATE INDEX IF NOT EXISTS idx_interviews_created ON interviews(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_interviews_platform_post ON interviews(platform, post_id);

      CREATE TABLE IF NOT EXISTS crawl_runs (
        id TEXT PRIMARY KEY,
        trigger TEXT NOT NULL,
        started_at TEXT NOT NULL,
        finished_at TEXT,
        status TEXT NOT NULL,
        scanned_count INTEGER NOT NULL DEFAULT 0,
        duplicate_count INTEGER NOT NULL DEFAULT 0,
        filtered_count INTEGER NOT NULL DEFAULT 0,
        saved_count INTEGER NOT NULL DEFAULT 0,
        warnings_json TEXT NOT NULL DEFAULT '[]',
        error_message TEXT,
        range_label TEXT
      );

      CREATE TABLE IF NOT EXISTS master_guide_progress (
        unit_id TEXT PRIMARY KEY,
        status TEXT NOT NULL DEFAULT 'unread',
        checked_ids_json TEXT NOT NULL DEFAULT '[]',
        starred INTEGER NOT NULL DEFAULT 0,
        note TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL
      );
    `);

    // Safe forward migration for existing DBs
    for (const alterSql of [
      'ALTER TABLE crawl_runs ADD COLUMN range_label TEXT',
      "ALTER TABLE interviews ADD COLUMN study_status TEXT NOT NULL DEFAULT 'unread'",
      'ALTER TABLE interviews ADD COLUMN completion_percent INTEGER NOT NULL DEFAULT 0',
      "ALTER TABLE interviews ADD COLUMN checked_questions_json TEXT NOT NULL DEFAULT '[]'",
    ]) {
      try {
        this.db.run(alterSql);
      } catch {
        // column already exists
      }
    }
    // Backfill legacy reviewed=1 rows into study_status='done', completion_percent=100
    this.db.run(
      "UPDATE interviews SET study_status = 'done', completion_percent = 100 WHERE reviewed = 1 AND study_status = 'unread'"
    );
    // Migrate legacy 'Agent' track value to 'Agent开发'
    this.db.run("UPDATE interviews SET track = 'Agent开发' WHERE track = 'Agent'");
    this.db.run(
      "UPDATE interviews SET secondary_tracks_json = REPLACE(secondary_tracks_json, '\"Agent\"', '\"Agent开发\"') WHERE secondary_tracks_json LIKE '%\"Agent\"%'"
    );
    // Heal stale 'running' crawl runs left behind if the app closed mid-crawl
    this.db.run(
      "UPDATE crawl_runs SET status = 'partial', finished_at = COALESCE(finished_at, started_at), warnings_json = '[\"上次运行因应用关闭或更新中断\"]' WHERE status = 'running'"
    );
  }

  persist(): void {
    const data = this.db.export();
    const tmpPath = `${this.dbPath}.tmp`;
    fs.writeFileSync(tmpPath, Buffer.from(data));
    fs.renameSync(tmpPath, this.dbPath);
  }

  close(): void {
    if (this.db) {
      this.persist();
      this.db.close();
    }
  }

  // ---------- KV & Settings ----------

  getKv(key: string): string | null {
    const stmt = this.db.prepare('SELECT value FROM kv_store WHERE key = ?');
    stmt.bind([key]);
    const found = stmt.step() ? (stmt.getAsObject().value as string) : null;
    stmt.free();
    return found;
  }

  setKv(key: string, value: string): void {
    const stmt = this.db.prepare(
      'INSERT INTO kv_store(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
    );
    stmt.run([key, value]);
    stmt.free();
    this.persist();
  }

  getSettings(): AppSettings {
    const defaults = createDefaultSettings(this.defaultOutputDir);
    const raw = this.getKv('app_settings');
    if (!raw) return defaults;
    try {
      const parsed = JSON.parse(raw) as Partial<AppSettings>;
      const migratedSubs =
        Array.isArray(parsed.subscriptions) && parsed.subscriptions.length > 0
          ? parsed.subscriptions.map((s) => ({
              ...s,
              trackHint: (String(s.trackHint) === 'Agent' ? 'Agent开发' : s.trackHint) as AppSettings['subscriptions'][number]['trackHint'],
            }))
          : defaults.subscriptions;
      return {
        ...defaults,
        ...parsed,
        agyCli: { ...defaults.agyCli, ...(parsed.agyCli || {}) },
        textModel: { ...defaults.textModel, ...(parsed.textModel || {}) },
        visionModel: { ...defaults.visionModel, ...(parsed.visionModel || {}) },
        subscriptions: migratedSubs,
      };
    } catch {
      return defaults;
    }
  }

  saveSettings(patch: Partial<AppSettings>): AppSettings {
    const current = this.getSettings();
    const merged: AppSettings = {
      ...current,
      ...patch,
      agyCli: { ...current.agyCli, ...(patch.agyCli || {}) },
      textModel: { ...current.textModel, ...(patch.textModel || {}) },
      visionModel: { ...current.visionModel, ...(patch.visionModel || {}) },
      subscriptions: patch.subscriptions ?? current.subscriptions,
    };
    this.setKv('app_settings', JSON.stringify(merged));
    return merged;
  }

  getLastDailyRunDate(): string | null {
    return this.getKv('last_daily_run_date');
  }

  setLastDailyRunDate(dateStr: string): void {
    this.setKv('last_daily_run_date', dateStr);
  }

  // ---------- Seen Posts Deduplication ----------

  hasSeenPost(platform: Platform, postId: string): boolean {
    const stmt = this.db.prepare('SELECT 1 FROM seen_posts WHERE platform = ? AND post_id = ? LIMIT 1');
    stmt.bind([platform, postId]);
    const exists = stmt.step();
    stmt.free();
    return exists;
  }

  markPostSeen(platform: Platform, postId: string, status: 'saved' | 'filtered' | 'error', reason = ''): void {
    const stmt = this.db.prepare(`
      INSERT INTO seen_posts(platform, post_id, status, reason, seen_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(platform, post_id) DO UPDATE SET
        status = excluded.status,
        reason = excluded.reason,
        seen_at = excluded.seen_at
    `);
    stmt.run([platform, postId, status, reason, new Date().toISOString()]);
    stmt.free();
    this.persist();
  }

  // ---------- Interviews ----------

  private rowToRecord(row: Record<string, unknown>): InterviewRecord {
    const structured = JSON.parse(String(row.structured_json)) as StructuredInterview;
    const rawStatus = String(row.study_status || '');
    const studyStatus: StudyStatus =
      rawStatus === 'done' || rawStatus === 'reading' || rawStatus === 'unread'
        ? rawStatus
        : Boolean(row.reviewed)
          ? 'done'
          : 'unread';
    const rawPercent = Number(row.completion_percent ?? (studyStatus === 'done' ? 100 : 0));
    const completionPercent = Math.min(100, Math.max(0, Math.round(rawPercent)));
    let checkedQuestions: string[] = [];
    try {
      const parsed = JSON.parse(String(row.checked_questions_json || '[]'));
      if (Array.isArray(parsed)) checkedQuestions = parsed.map(String);
    } catch {
      checkedQuestions = [];
    }

    return {
      id: String(row.id),
      platform: String(row.platform) as Platform,
      postId: String(row.post_id),
      sourceUrl: String(row.source_url),
      title: String(row.title),
      rawTitle: String(row.raw_title),
      category: String(row.category) as InterviewRecord['category'],
      track: String(row.track) as InterviewRecord['track'],
      secondaryTracks: (JSON.parse(String(row.secondary_tracks_json || '[]')) as InterviewRecord['secondaryTracks']).filter(
        (t) => t !== '待分类' && t !== String(row.track)
      ),
      company: String(row.company),
      department: String(row.department || ''),
      role: String(row.role),
      round: String(row.round),
      publishDate: String(row.publish_date),
      createdAt: String(row.created_at),
      tags: JSON.parse(String(row.tags_json || '[]')),
      baguCount: Number(row.bagu_count || 0),
      codingCount: Number(row.coding_count || 0),
      projectCount: Number(row.project_count || 0),
      filePath: String(row.file_path),
      organizerMode:
        String(row.organizer_mode) === 'agy-cli'
          ? 'agy-cli'
          : String(row.organizer_mode) === 'heuristic'
            ? 'heuristic'
            : 'llm',
      structured,
      starred: Boolean(row.starred),
      reviewed: studyStatus === 'done',
      studyStatus,
      completionPercent,
      checkedQuestions,
    };
  }

  upsertInterview(record: InterviewRecord): void {
    const stmt = this.db.prepare(`
      INSERT INTO interviews (
        id, platform, post_id, source_url, title, raw_title,
        category, track, secondary_tracks_json, company, department,
        role, round, publish_date, created_at, tags_json,
        bagu_count, coding_count, project_count, file_path,
        organizer_mode, structured_json, starred, reviewed,
        study_status, completion_percent, checked_questions_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        category = excluded.category,
        track = excluded.track,
        secondary_tracks_json = excluded.secondary_tracks_json,
        company = excluded.company,
        department = excluded.department,
        role = excluded.role,
        round = excluded.round,
        publish_date = excluded.publish_date,
        tags_json = excluded.tags_json,
        bagu_count = excluded.bagu_count,
        coding_count = excluded.coding_count,
        project_count = excluded.project_count,
        file_path = excluded.file_path,
        organizer_mode = excluded.organizer_mode,
        structured_json = excluded.structured_json,
        starred = excluded.starred,
        reviewed = excluded.reviewed,
        study_status = excluded.study_status,
        completion_percent = excluded.completion_percent,
        checked_questions_json = excluded.checked_questions_json
    `);
    stmt.run([
      record.id,
      record.platform,
      record.postId,
      record.sourceUrl,
      record.title,
      record.rawTitle,
      record.category,
      record.track,
      JSON.stringify(record.secondaryTracks),
      record.company,
      record.department,
      record.role,
      record.round,
      record.publishDate,
      record.createdAt,
      JSON.stringify(record.tags),
      record.baguCount,
      record.codingCount,
      record.projectCount,
      record.filePath,
      record.organizerMode,
      JSON.stringify(record.structured),
      record.starred ? 1 : 0,
      record.studyStatus === 'done' || record.reviewed ? 1 : 0,
      record.studyStatus || (record.reviewed ? 'done' : 'unread'),
      Math.min(100, Math.max(0, Math.round(record.completionPercent ?? (record.reviewed ? 100 : 0)))),
      JSON.stringify(record.checkedQuestions || []),
    ]);
    stmt.free();
    this.persist();
  }

  getInterviewById(id: string): InterviewRecord | null {
    const stmt = this.db.prepare('SELECT * FROM interviews WHERE id = ?');
    stmt.bind([id]);
    const rec = stmt.step() ? this.rowToRecord(stmt.getAsObject()) : null;
    stmt.free();
    return rec;
  }

  findInterviewByPlatformPost(platform: Platform, postId: string): InterviewRecord | null {
    const stmt = this.db.prepare('SELECT * FROM interviews WHERE platform = ? AND post_id = ? LIMIT 1');
    stmt.bind([platform, postId]);
    const rec = stmt.step() ? this.rowToRecord(stmt.getAsObject()) : null;
    stmt.free();
    return rec;
  }

  listInterviews(filter?: LibraryFilter): InterviewRecord[] {
    const clauses: string[] = [];
    const params: Array<string | number> = [];

    if (filter?.category && filter.category !== '全部') {
      clauses.push('category = ?');
      params.push(filter.category);
    }
    if (filter?.track && filter.track !== '全部') {
      clauses.push('(track = ? OR secondary_tracks_json LIKE ?)');
      params.push(filter.track, `%"${filter.track}"%`);
    }
    if (filter?.platform && filter.platform !== '全部') {
      clauses.push('platform = ?');
      params.push(filter.platform);
    }
    if (filter?.company && filter.company !== '全部') {
      clauses.push('company = ?');
      params.push(filter.company);
    }
    if (filter?.dateFrom && /^\d{4}-\d{2}-\d{2}$/.test(filter.dateFrom)) {
      clauses.push('publish_date >= ?');
      params.push(filter.dateFrom);
    }
    if (filter?.dateTo && /^\d{4}-\d{2}-\d{2}$/.test(filter.dateTo)) {
      clauses.push('publish_date <= ?');
      params.push(filter.dateTo);
    }
    if (filter?.studyStatus && filter.studyStatus !== '全部') {
      clauses.push('study_status = ?');
      params.push(filter.studyStatus);
    }
    if (filter?.onlyStarred) {
      clauses.push('starred = 1');
    }
    if (filter?.onlyUnreviewed) {
      clauses.push("study_status != 'done'");
    }
    if (filter?.search && filter.search.trim()) {
      const q = `%${filter.search.trim().toLowerCase()}%`;
      clauses.push(
        '(LOWER(title) LIKE ? OR LOWER(company) LIKE ? OR LOWER(role) LIKE ? OR LOWER(tags_json) LIKE ? OR LOWER(structured_json) LIKE ?)'
      );
      params.push(q, q, q, q, q);
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const stmt = this.db.prepare(`SELECT * FROM interviews ${whereSql} ORDER BY publish_date DESC, created_at DESC`);
    stmt.bind(params);

    const results: InterviewRecord[] = [];
    while (stmt.step()) {
      results.push(this.rowToRecord(stmt.getAsObject()));
    }
    stmt.free();
    return results;
  }

  toggleInterviewFlag(id: string, flag: 'starred' | 'reviewed'): InterviewRecord | null {
    const existing = this.getInterviewById(id);
    if (!existing) return null;
    if (flag === 'reviewed') {
      const nextStatus: StudyStatus = existing.studyStatus === 'done' ? 'unread' : 'done';
      return this.updateInterviewProgress(id, { studyStatus: nextStatus });
    }
    const nextVal = existing.starred ? 0 : 1;
    const stmt = this.db.prepare('UPDATE interviews SET starred = ? WHERE id = ?');
    stmt.run([nextVal, id]);
    stmt.free();
    this.persist();
    return this.getInterviewById(id);
  }

  updateInterviewProgress(
    id: string,
    patch: InterviewProgressPatch
  ): InterviewRecord | null {
    const existing = this.getInterviewById(id);
    if (!existing) return null;

    let studyStatus: StudyStatus = existing.studyStatus;
    let completionPercent = existing.completionPercent;
    let checkedQuestions = existing.checkedQuestions;

    if (Array.isArray(patch.checkedQuestions)) {
      checkedQuestions = Array.from(new Set(patch.checkedQuestions));
      const totalCheckable = Math.max(1, existing.baguCount + existing.codingCount);
      completionPercent = Math.min(
        100,
        Math.round((checkedQuestions.length / totalCheckable) * 100)
      );
      studyStatus =
        completionPercent === 0 ? 'unread' : completionPercent >= 100 ? 'done' : 'reading';
    }

    if (typeof patch.completionPercent === 'number' && Number.isFinite(patch.completionPercent)) {
      completionPercent = Math.min(100, Math.max(0, Math.round(patch.completionPercent)));
      if (!patch.studyStatus) {
        studyStatus =
          completionPercent === 0 ? 'unread' : completionPercent >= 100 ? 'done' : 'reading';
      }
      if (completionPercent === 0) {
        checkedQuestions = [];
      }
    }

    if (patch.studyStatus) {
      studyStatus = patch.studyStatus;
      if (patch.completionPercent === undefined && !Array.isArray(patch.checkedQuestions)) {
        if (studyStatus === 'done') {
          completionPercent = 100;
        } else if (studyStatus === 'unread') {
          completionPercent = 0;
          checkedQuestions = [];
        } else if (studyStatus === 'reading' && (completionPercent === 0 || completionPercent === 100)) {
          completionPercent = 50;
        }
      }
    }

    const reviewed = studyStatus === 'done' ? 1 : 0;
    const stmt = this.db.prepare(`
      UPDATE interviews
      SET study_status = ?, completion_percent = ?, checked_questions_json = ?, reviewed = ?
      WHERE id = ?
    `);
    stmt.run([studyStatus, completionPercent, JSON.stringify(checkedQuestions), reviewed, id]);
    stmt.free();
    this.persist();
    return this.getInterviewById(id);
  }

  deleteInterview(id: string): InterviewRecord | null {
    const existing = this.getInterviewById(id);
    if (!existing) return null;
    const stmt = this.db.prepare('DELETE FROM interviews WHERE id = ?');
    stmt.run([id]);
    stmt.free();
    // Allow re-importing if user explicitly deleted it
    const seenStmt = this.db.prepare('DELETE FROM seen_posts WHERE platform = ? AND post_id = ?');
    seenStmt.run([existing.platform, existing.postId]);
    seenStmt.free();
    this.persist();
    return existing;
  }

  getLibraryStats(): LibraryStats {
    const all = this.listInterviews();
    const today = new Date().toISOString().slice(0, 10);
    const companyCounts = new Map<string, number>();
    let internship = 0;
    let autumn = 0;
    let javaTrack = 0;
    let agentTrack = 0;
    let todaySaved = 0;

    for (const item of all) {
      if (item.category === '实习') internship += 1;
      if (item.category === '秋招') autumn += 1;
      if (item.track === 'Java后端' || item.secondaryTracks.includes('Java后端')) javaTrack += 1;
      if (item.track === 'Agent开发' || item.secondaryTracks.includes('Agent开发')) agentTrack += 1;
      if (item.createdAt.slice(0, 10) === today) todaySaved += 1;
      companyCounts.set(item.company, (companyCounts.get(item.company) || 0) + 1);
    }

    const companies = Array.from(companyCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-CN'));

    return {
      total: all.length,
      internship,
      autumn,
      javaTrack,
      agentTrack,
      todaySaved,
      companies,
    };
  }

  // ---------- Crawl Runs ----------

  saveCrawlRun(run: CrawlRunSummary): void {
    const stmt = this.db.prepare(`
      INSERT INTO crawl_runs (
        id, trigger, started_at, finished_at, status,
        scanned_count, duplicate_count, filtered_count, saved_count,
        warnings_json, error_message, range_label
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        finished_at = excluded.finished_at,
        status = excluded.status,
        scanned_count = excluded.scanned_count,
        duplicate_count = excluded.duplicate_count,
        filtered_count = excluded.filtered_count,
        saved_count = excluded.saved_count,
        warnings_json = excluded.warnings_json,
        error_message = excluded.error_message,
        range_label = excluded.range_label
    `);
    stmt.run([
      run.id,
      run.trigger,
      run.startedAt,
      run.finishedAt ?? null,
      run.status,
      run.scannedCount,
      run.duplicateCount,
      run.filteredCount,
      run.savedCount,
      JSON.stringify(run.warnings),
      run.errorMessage ?? null,
      run.rangeLabel ?? null,
    ]);
    stmt.free();
    this.persist();
  }

  listCrawlRuns(limit = 20): CrawlRunSummary[] {
    const stmt = this.db.prepare('SELECT * FROM crawl_runs ORDER BY started_at DESC LIMIT ?');
    stmt.bind([limit]);
    const list: CrawlRunSummary[] = [];
    while (stmt.step()) {
      const row = stmt.getAsObject();
      list.push({
        id: String(row.id),
        trigger: String(row.trigger) as CrawlRunSummary['trigger'],
        startedAt: String(row.started_at),
        finishedAt: row.finished_at ? String(row.finished_at) : undefined,
        status: String(row.status) as CrawlRunSummary['status'],
        scannedCount: Number(row.scanned_count || 0),
        duplicateCount: Number(row.duplicate_count || 0),
        filteredCount: Number(row.filtered_count || 0),
        savedCount: Number(row.saved_count || 0),
        warnings: JSON.parse(String(row.warnings_json || '[]')),
        errorMessage: row.error_message ? String(row.error_message) : undefined,
        rangeLabel: row.range_label ? String(row.range_label) : undefined,
      });
    }
    stmt.free();
    return list;
  }

  // ---------- Master Guide Progress ----------

  private rowToMasterProgress(row: Record<string, unknown>): MasterUnitProgress {
    const rawStatus = String(row.status || 'unread');
    const status: StudyStatus =
      rawStatus === 'done' || rawStatus === 'reading' || rawStatus === 'unread'
        ? rawStatus
        : 'unread';
    let checkedQuestionIds: string[] = [];
    try {
      const parsed = JSON.parse(String(row.checked_ids_json || '[]'));
      if (Array.isArray(parsed)) {
        checkedQuestionIds = Array.from(new Set(parsed.map(String)));
      }
    } catch {
      checkedQuestionIds = [];
    }
    return {
      unitId: String(row.unit_id),
      status,
      checkedQuestionIds,
      starred: Boolean(row.starred),
      note: String(row.note || ''),
      updatedAt: String(row.updated_at || ''),
    };
  }

  getAllMasterProgress(): Record<string, MasterUnitProgress> {
    const stmt = this.db.prepare('SELECT * FROM master_guide_progress');
    const result: Record<string, MasterUnitProgress> = {};
    while (stmt.step()) {
      const prog = this.rowToMasterProgress(stmt.getAsObject());
      result[prog.unitId] = prog;
    }
    stmt.free();
    return result;
  }

  getMasterProgress(unitId: string): MasterUnitProgress {
    const stmt = this.db.prepare('SELECT * FROM master_guide_progress WHERE unit_id = ?');
    stmt.bind([unitId]);
    const found = stmt.step() ? this.rowToMasterProgress(stmt.getAsObject()) : null;
    stmt.free();
    return (
      found ?? {
        unitId,
        status: 'unread',
        checkedQuestionIds: [],
        starred: false,
        note: '',
        updatedAt: '',
      }
    );
  }

  updateMasterProgress(
    unitId: string,
    patch: MasterGuideProgressPatch
  ): MasterUnitProgress {
    const existing = this.getMasterProgress(unitId);
    const unit = findMasterUnit(unitId);
    const allQuestionIds = unit ? unit.questions.map((q) => q.id) : [];
    const validIdSet = allQuestionIds.length > 0 ? new Set(allQuestionIds) : null;

    let status: StudyStatus = existing.status;
    let checkedQuestionIds = existing.checkedQuestionIds;

    if (Array.isArray(patch.checkedQuestionIds)) {
      const normalized = Array.from(new Set(patch.checkedQuestionIds.map(String)));
      checkedQuestionIds = validIdSet
        ? normalized.filter((qid) => validIdSet.has(qid))
        : normalized;
      if (!patch.status) {
        if (checkedQuestionIds.length === 0) {
          status = 'unread';
        } else if (allQuestionIds.length > 0 && checkedQuestionIds.length >= allQuestionIds.length) {
          status = 'done';
        } else {
          status = 'reading';
        }
      }
    }

    if (patch.status) {
      status = patch.status;
      if (!Array.isArray(patch.checkedQuestionIds)) {
        if (status === 'done' && allQuestionIds.length > 0) {
          checkedQuestionIds = [...allQuestionIds];
        } else if (status === 'unread') {
          checkedQuestionIds = [];
        }
      }
    }

    const starred = typeof patch.starred === 'boolean' ? patch.starred : existing.starred;
    const note = typeof patch.note === 'string' ? patch.note : existing.note;
    const updatedAt = new Date().toISOString();

    const stmt = this.db.prepare(`
      INSERT INTO master_guide_progress (unit_id, status, checked_ids_json, starred, note, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(unit_id) DO UPDATE SET
        status = excluded.status,
        checked_ids_json = excluded.checked_ids_json,
        starred = excluded.starred,
        note = excluded.note,
        updated_at = excluded.updated_at
    `);
    stmt.run([
      unitId,
      status,
      JSON.stringify(checkedQuestionIds),
      starred ? 1 : 0,
      note,
      updatedAt,
    ]);
    stmt.free();
    this.persist();

    return {
      unitId,
      status,
      checkedQuestionIds,
      starred,
      note,
      updatedAt,
    };
  }
}
