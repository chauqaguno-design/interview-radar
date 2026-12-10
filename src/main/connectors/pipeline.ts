import crypto from 'node:crypto';
import type {
  CrawlProgressEvent,
  CrawlRunSummary,
  InterviewRecord,
  OrganizerMode,
  RangeExploreRequest,
  RawPostInput,
  RecruitmentCategory,
  TrackDirection,
} from '../../shared/types';
import { isDateInRange } from '../../shared/dateRange';
import { LocalDatabase } from '../storage/database';
import { writeInterviewMarkdownFile } from '../storage/markdownWriter';
import {
  batchTriageCandidates,
  organizeRawPost,
  organizeRawPostsBatch,
} from '../ai/organizer';
import {
  extractNowcoderUrl,
  fetchNowcoderPost,
  searchNowcoder,
} from './nowcoder';
import {
  extractXhsUrl,
  fetchXiaohongshuNote,
  searchXiaohongshu,
} from './xiaohongshu';
import {
  createWorkerWindow,
  PlatformAuthError,
  randomJitter,
} from './sessionManager';
import type { BrowserWindow } from 'electron';
import { DEMO_SAMPLES } from '../storage/demoSamples';

export interface PipelineHooks {
  onProgress?: (event: CrawlProgressEvent) => void;
  onNotify?: (title: string, body: string) => void;
}

interface SearchQuerySpec {
  keyword: string;
  platforms: Array<'nowcoder' | 'xiaohongshu'>;
  trackHint: TrackDirection;
  categoryHint?: RecruitmentCategory;
}

export class CrawlPipeline {
  private running = false;
  private cancelRequested = false;

  constructor(
    private readonly db: LocalDatabase,
    private readonly hooks: PipelineHooks = {}
  ) {}

  isRunning(): boolean {
    return this.running;
  }

  cancelCurrentRun(): boolean {
    if (!this.running) return false;
    this.cancelRequested = true;
    return true;
  }

  private emit(event: CrawlProgressEvent): void {
    this.hooks.onProgress?.(event);
  }

  private persistStructuredRecord(params: {
    raw: RawPostInput;
    structured: InterviewRecord['structured'];
    organizerMode: OrganizerMode;
    existingId?: string;
    previousFilePath?: string;
  }): InterviewRecord {
    const settings = this.db.getSettings();
    const id = params.existingId || crypto.randomUUID();
    const createdAt = new Date().toISOString();

    const { filePath } = writeInterviewMarkdownFile({
      id,
      outputDir: settings.outputDir,
      layout: settings.directoryLayout,
      platform: params.raw.platform,
      postId: params.raw.postId,
      sourceUrl: params.raw.url,
      createdAt,
      organizerMode: params.organizerMode,
      structured: params.structured,
      projectPolicy: settings.projectPolicy,
      previousFilePath: params.previousFilePath,
    });

    const baguCount = params.structured.baguSections.reduce(
      (sum, s) => sum + s.questions.length,
      0
    );
    const codingCount =
      params.structured.algorithms.length + params.structured.scenarios.length;
    const projectCount = params.structured.projectQuestions.length;

    const dept = params.structured.department ? ` - ${params.structured.department}` : '';
    const title = `${params.structured.company}${dept} · ${params.structured.role}（${params.structured.round}）`;

    const existingRec = params.existingId ? this.db.getInterviewById(params.existingId) : null;

    const record: InterviewRecord = {
      id,
      platform: params.raw.platform,
      postId: params.raw.postId,
      sourceUrl: params.raw.url,
      title,
      rawTitle: params.raw.title,
      category: params.structured.category,
      track: params.structured.track,
      secondaryTracks: params.structured.secondaryTracks,
      company: params.structured.company,
      department: params.structured.department || '',
      role: params.structured.role,
      round: params.structured.round,
      publishDate: params.structured.publishDate,
      createdAt,
      tags: params.structured.tags,
      baguCount,
      codingCount,
      projectCount,
      filePath,
      organizerMode: params.organizerMode,
      structured: params.structured,
      starred: existingRec?.starred ?? false,
      reviewed: existingRec?.reviewed ?? false,
      studyStatus: existingRec?.studyStatus ?? 'unread',
      completionPercent: existingRec?.completionPercent ?? 0,
      checkedQuestions: existingRec?.checkedQuestions ?? [],
    };

    this.db.upsertInterview(record);
    this.db.markPostSeen(params.raw.platform, params.raw.postId, 'saved');
    return record;
  }

  private async executeBatchCrawl(params: {
    trigger: 'manual' | 'scheduled' | 'range-explore';
    queries: SearchQuerySpec[];
    maxPostsPerKeyword: number;
    startDate?: string;
    endDate?: string;
    markDailyRunDate?: boolean;
  }): Promise<CrawlRunSummary> {
    if (this.running) {
      throw new Error('当前已有同步或探索任务正在运行，请等待完成或先点击停止');
    }

    this.running = true;
    this.cancelRequested = false;

    const runId = crypto.randomUUID();
    const settings = this.db.getSettings();
    const rangeLabel =
      params.startDate && params.endDate
        ? `${params.startDate} ~ ${params.endDate}`
        : undefined;

    const run: CrawlRunSummary = {
      id: runId,
      trigger: params.trigger,
      startedAt: new Date().toISOString(),
      status: 'running',
      scannedCount: 0,
      duplicateCount: 0,
      filteredCount: 0,
      savedCount: 0,
      warnings: [],
      rangeLabel,
    };
    this.db.saveCrawlRun(run);
    this.emit({
      runId,
      stage: 'starting',
      message: rangeLabel
        ? `准备探索 ${rangeLabel} 期间的面经…`
        : '准备开始今日面经采集任务…',
    });

    const xhsHalted = { stopped: false };
    const nowcoderHalted = { stopped: false };
    let sharedXhsWin: BrowserWindow | null = null;
    const getSharedXhsWin = () => {
      if (!sharedXhsWin || sharedXhsWin.isDestroyed()) {
        sharedXhsWin = createWorkerWindow('xiaohongshu');
      }
      return sharedXhsWin;
    };

    try {
      if (params.queries.length === 0) {
        run.warnings.push('尚未启用任何关键词，请在「偏好设置」开启订阅词或输入自定义探索关键词');
      }

      const candidates: Array<{
        platform: 'nowcoder' | 'xiaohongshu';
        postId: string;
        url: string;
        title: string;
        keyword: string;
        trackHint: TrackDirection;
        categoryHint?: RecruitmentCategory;
        topicTags?: string[];
        snippet?: string;
        publishDate?: string;
      }> = [];
      const batchSeen = new Set<string>();

      // Phase 1: Search candidates across keywords & platforms
      for (const q of params.queries) {
        if (this.cancelRequested) break;

        if (q.platforms.includes('nowcoder') && !nowcoderHalted.stopped) {
          this.emit({
            runId,
            stage: 'searching',
            platform: 'nowcoder',
            message: rangeLabel
              ? `正在牛客探索「${q.keyword}」（${rangeLabel}）…`
              : `正在牛客搜索「${q.keyword}」…`,
          });
          try {
            const list = await searchNowcoder(q.keyword, {
              limit: params.maxPostsPerKeyword,
              startDate: params.startDate,
              endDate: params.endDate,
            });
            for (const item of list) {
              const key = `nowcoder:${item.postId}`;
              if (batchSeen.has(key)) continue;
              batchSeen.add(key);
              candidates.push({
                platform: 'nowcoder',
                postId: item.postId,
                url: item.url,
                title: item.title,
                keyword: q.keyword,
                trackHint: q.trackHint,
                categoryHint: q.categoryHint,
                topicTags: item.topicTags,
                snippet: item.snippet,
                publishDate: item.publishDate,
              });
            }
          } catch (err) {
            if (err instanceof PlatformAuthError) {
              nowcoderHalted.stopped = true;
              run.warnings.push(err.message);
            } else {
              run.warnings.push(
                `牛客搜索「${q.keyword}」失败：${err instanceof Error ? err.message : String(err)}`
              );
            }
          }
          if (!this.cancelRequested) await randomJitter(1400, 2600);
        }

        if (this.cancelRequested) break;

        if (q.platforms.includes('xiaohongshu') && !xhsHalted.stopped) {
          this.emit({
            runId,
            stage: 'searching',
            platform: 'xiaohongshu',
            message: rangeLabel
              ? `正在小红书探索「${q.keyword}」（${rangeLabel}）…`
              : `正在小红书搜索「${q.keyword}」…`,
          });
          try {
            const list = await searchXiaohongshu(
              q.keyword,
              {
                limit: params.maxPostsPerKeyword,
                startDate: params.startDate,
                endDate: params.endDate,
              },
              getSharedXhsWin()
            );
            for (const item of list) {
              const key = `xiaohongshu:${item.postId}`;
              if (batchSeen.has(key)) continue;
              batchSeen.add(key);
              candidates.push({
                platform: 'xiaohongshu',
                postId: item.postId,
                url: item.url,
                title: item.title,
                keyword: q.keyword,
                trackHint: q.trackHint,
                categoryHint: q.categoryHint,
                publishDate: item.publishDate,
              });
            }
          } catch (err) {
            if (err instanceof PlatformAuthError) {
              xhsHalted.stopped = true;
              run.warnings.push(err.message);
            } else {
              run.warnings.push(
                `小红书搜索「${q.keyword}」失败：${err instanceof Error ? err.message : String(err)}`
              );
            }
          }
          if (!this.cancelRequested) await randomJitter(3200, 5000);
        }
      }

      run.scannedCount = candidates.length;

      // Interleave NowCoder & Xiaohongshu candidates so both platforms enter the library evenly
      const ncQueue = candidates.filter((c) => c.platform === 'nowcoder');
      const xhsQueue = candidates.filter((c) => c.platform === 'xiaohongshu');
      const orderedCandidates: typeof candidates = [];
      const maxLen = Math.max(ncQueue.length, xhsQueue.length);
      for (let i = 0; i < maxLen; i++) {
        if (i < ncQueue.length) orderedCandidates.push(ncQueue[i]);
        if (i < xhsQueue.length) orderedCandidates.push(xhsQueue[i]);
      }

      // Phase 2A: Deduplicate first, then run Stage A Fast Batch Pre-Fetch Triage (15 posts/call!)
      const unseenCandidates: typeof orderedCandidates = [];
      for (const cand of orderedCandidates) {
        if (this.db.hasSeenPost(cand.platform, cand.postId)) {
          run.duplicateCount += 1;
        } else {
          unseenCandidates.push(cand);
        }
      }

      const survivorCandidates: typeof orderedCandidates = [];
      if (unseenCandidates.length > 0 && !this.cancelRequested) {
        this.emit({
          runId,
          stage: 'organizing',
          message: `正在批量快筛 ${unseenCandidates.length} 条新候选帖子（每批 15 篇加速判断）…`,
        });

        const triageInputs = unseenCandidates.map((c) => ({
          key: `${c.platform}:${c.postId}`,
          platform: c.platform,
          title: c.title,
          snippet: c.snippet,
          topicTags: c.topicTags,
          publishDate: c.publishDate,
        }));

        const decisions = await batchTriageCandidates(triageInputs, settings, 15);
        for (const cand of unseenCandidates) {
          const key = `${cand.platform}:${cand.postId}`;
          const dec = decisions.get(key);
          if (dec && !dec.keep) {
            run.filteredCount += 1;
            this.db.markPostSeen(
              cand.platform,
              cand.postId,
              'filtered',
              `[批量快筛] ${dec.reason || '非目标岗位或非一手面经'}`
            );
          } else {
            survivorCandidates.push(cand);
          }
        }

        const triageFiltered = unseenCandidates.length - survivorCandidates.length;
        this.emit({
          runId,
          stage: 'organizing',
          message: `批量快筛完成：保留 ${survivorCandidates.length} 篇高价值候选，直接拦截 ${triageFiltered} 篇杂帖`,
        });
      }

      // Phase 2B: Fetch details in mini-waves and batch-organize 4-5 pure-text posts at once!
      type PendingFetched = {
        raw: RawPostInput;
        cand: (typeof survivorCandidates)[number];
      };
      const pendingTextWave: PendingFetched[] = [];

      const flushWave = async (wave: PendingFetched[], label: string) => {
        if (wave.length === 0) return;
        this.emit({
          runId,
          stage: 'organizing',
          message: label,
        });
        try {
          const batchMap = await organizeRawPostsBatch(
            wave.map((w) => w.raw),
            settings
          );
          for (const item of wave) {
            const key = `${item.raw.platform}:${item.raw.postId}`;
            const organized = batchMap.get(key);
            if (!organized) continue;

            if (organized.structured.category === '待分类' && item.cand.categoryHint) {
              organized.structured.category = item.cand.categoryHint;
            }
            if (organized.structured.track === '待分类' && item.cand.trackHint !== '待分类') {
              organized.structured.track = item.cand.trackHint;
            }
            organized.structured.secondaryTracks = organized.structured.secondaryTracks.filter(
              (t) => t !== '待分类' && t !== organized.structured.track
            );

            if (!organized.structured.isValidInterview) {
              run.filteredCount += 1;
              this.db.markPostSeen(
                item.raw.platform,
                item.raw.postId,
                'filtered',
                organized.structured.rejectReason || '非有效面经'
              );
            } else {
              this.persistStructuredRecord({
                raw: item.raw,
                structured: organized.structured,
                organizerMode: organized.mode,
              });
              run.savedCount += 1;
            }
          }
        } catch (err) {
          run.warnings.push(
            `批量整理面经失败：${err instanceof Error ? err.message : String(err)}`
          );
        }
      };

      let idx = 0;
      for (const cand of survivorCandidates) {
        if (this.cancelRequested) break;
        idx += 1;
        if (
          (cand.platform === 'xiaohongshu' && xhsHalted.stopped) ||
          (cand.platform === 'nowcoder' && nowcoderHalted.stopped)
        ) {
          continue;
        }

        this.emit({
          runId,
          stage: 'fetching',
          platform: cand.platform,
          current: idx,
          total: survivorCandidates.length,
          message: `拉取正文 (${idx}/${survivorCandidates.length})：${cand.title.slice(0, 32)}`,
        });

        let raw: RawPostInput;
        try {
          raw =
            cand.platform === 'nowcoder'
              ? await fetchNowcoderPost(cand.url, cand.keyword)
              : await fetchXiaohongshuNote(cand.url, cand.keyword, getSharedXhsWin());
          if (cand.topicTags && cand.topicTags.length > 0) {
            raw.topicTags = Array.from(new Set([...(raw.topicTags || []), ...cand.topicTags]));
          }
          if ((!raw.title || raw.title === '牛客面经' || raw.title === '小红书面经笔记') && cand.title) {
            raw.title = cand.title;
          }
        } catch (err) {
          if (err instanceof PlatformAuthError) {
            if (cand.platform === 'xiaohongshu') xhsHalted.stopped = true;
            if (cand.platform === 'nowcoder') nowcoderHalted.stopped = true;
            run.warnings.push(err.message);
            continue;
          }
          run.warnings.push(
            `抓取详情失败 (${cand.title.slice(0, 20)})：${err instanceof Error ? err.message : String(err)}`
          );
          continue;
        }

        if (this.cancelRequested) break;

        // Date-range check BEFORE spending AI quota
        if (params.startDate || params.endDate) {
          if (!isDateInRange(raw.publishDate, params.startDate, params.endDate)) {
            run.filteredCount += 1;
            continue;
          }
        }

        const hasImages = Boolean(raw.imageDataUrls && raw.imageDataUrls.length > 0);
        if (hasImages) {
          // Image-bearing posts (XHS screenshots) go through dedicated multimodal extraction
          await flushWave(
            [{ raw, cand }],
            `正在识图并整理 (${idx}/${survivorCandidates.length})：${raw.title.slice(0, 24)}…`
          );
        } else {
          pendingTextWave.push({ raw, cand });
          const waveChars = pendingTextWave.reduce(
            (sum, w) => sum + w.raw.content.length + w.raw.title.length,
            0
          );
          if (pendingTextWave.length >= 5 || waveChars >= 8500) {
            const batchToRun = pendingTextWave.splice(0, pendingTextWave.length);
            await flushWave(
              batchToRun,
              `正在批量 AI 整理 ${batchToRun.length} 篇面经（进度 ${idx}/${survivorCandidates.length}，打包加速中）…`
            );
          }
        }

        if (!this.cancelRequested) {
          if (cand.platform === 'xiaohongshu') {
            await randomJitter(4500, 7200);
          } else {
            await randomJitter(1400, 2400);
          }
        }
      }

      // Flush any remaining fetched pure-text posts cleanly (even if stopped early!)
      if (pendingTextWave.length > 0) {
        const tail = pendingTextWave.splice(0, pendingTextWave.length);
        await flushWave(
          tail,
          `正在批量 AI 整理剩余 ${tail.length} 篇面经…`
        );
      }

      if (this.cancelRequested) {
        run.warnings.unshift('已手动停止任务，停止前整理完的面经均已保存到本地');
        run.status = 'partial';
      } else {
        run.status = run.warnings.length > 0 && run.savedCount === 0 ? 'partial' : 'success';
      }
      run.finishedAt = new Date().toISOString();
      this.db.saveCrawlRun(run);
      if (params.markDailyRunDate && !this.cancelRequested) {
        this.db.setLastDailyRunDate(new Date().toISOString().slice(0, 10));
      }

      this.emit({
        runId,
        stage: 'done',
        message: `${rangeLabel ? `时段探索 (${rangeLabel})` : '今日同步'}完成：新增 ${run.savedCount} 篇，去重 ${run.duplicateCount} 篇，过滤/超出时段 ${run.filteredCount} 篇`,
      });

      if (run.savedCount > 0) {
        this.hooks.onNotify?.(
          rangeLabel ? '面经雷达 · 时段探索完成' : '面经雷达 · 今日同步完成',
          `新入库 ${run.savedCount} 篇面经（已过滤 ${run.filteredCount} 篇），点击查看最新八股清单。`
        );
      }

      return run;
    } catch (err) {
      run.status = 'failed';
      run.errorMessage = err instanceof Error ? err.message : String(err);
      run.finishedAt = new Date().toISOString();
      this.db.saveCrawlRun(run);
      this.emit({ runId, stage: 'error', message: `任务异常：${run.errorMessage}` });
      return run;
    } finally {
      if (sharedXhsWin && !sharedXhsWin.isDestroyed()) {
        sharedXhsWin.destroy();
      }
      this.running = false;
      this.cancelRequested = false;
    }
  }

  async runDailySync(trigger: 'manual' | 'scheduled' = 'manual'): Promise<CrawlRunSummary> {
    const settings = this.db.getSettings();
    const queries: SearchQuerySpec[] = settings.subscriptions
      .filter((s) => s.enabled && s.keyword.trim())
      .map((s) => ({
        keyword: s.keyword.trim(),
        platforms: s.platforms.filter((p) =>
          p === 'nowcoder' ? settings.nowcoderEnabled : settings.xiaohongshuEnabled
        ),
        trackHint: s.trackHint,
        categoryHint: s.categoryHint,
      }))
      .filter((q) => q.platforms.length > 0);

    return this.executeBatchCrawl({
      trigger,
      queries,
      maxPostsPerKeyword: settings.maxPostsPerKeyword,
      markDailyRunDate: true,
    });
  }

  async exploreByDateRange(request: RangeExploreRequest): Promise<CrawlRunSummary> {
    const startDate = request.startDate.trim();
    const endDate = request.endDate.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      throw new Error('请选择有效的起止日期（YYYY-MM-DD）');
    }
    if (startDate > endDate) {
      throw new Error('开始日期不能晚于结束日期');
    }
    const platforms: Array<'nowcoder' | 'xiaohongshu'> =
      request.platforms.length > 0 ? request.platforms : ['nowcoder'];
    const settings = this.db.getSettings();

    const customKeywords = (request.customKeywords || [])
      .map((k) => k.trim())
      .filter(Boolean);

    const queries: SearchQuerySpec[] =
      customKeywords.length > 0
        ? customKeywords.map((kw) => ({
            keyword: kw,
            platforms: [...platforms],
            trackHint: request.trackHint || '待分类',
            categoryHint: request.categoryHint,
          }))
        : settings.subscriptions
            .filter((s) => s.enabled && s.keyword.trim())
            .map((s) => ({
              keyword: s.keyword.trim(),
              platforms: s.platforms.filter((p) => platforms.includes(p)),
              trackHint: request.trackHint && request.trackHint !== '待分类' ? request.trackHint : s.trackHint,
              categoryHint: request.categoryHint || s.categoryHint,
            }))
            .filter((q) => q.platforms.length > 0);

    return this.executeBatchCrawl({
      trigger: 'range-explore',
      queries,
      maxPostsPerKeyword: Math.min(40, Math.max(3, request.maxPostsPerKeyword || 15)),
      startDate,
      endDate,
      markDailyRunDate: false,
    });
  }

  async importSingleUrl(rawInput: string): Promise<{
    ok: boolean;
    message: string;
    record?: InterviewRecord;
    needsAuthPlatform?: 'nowcoder' | 'xiaohongshu';
  }> {
    const runId = crypto.randomUUID();
    const ncUrl = extractNowcoderUrl(rawInput);
    const xhsUrl = extractXhsUrl(rawInput);
    const targetUrl = ncUrl || xhsUrl;

    if (!targetUrl) {
      return {
        ok: false,
        message: '未识别到有效的牛客网或小红书链接（可直接粘贴小红书 App 复制的整段分享口令）',
      };
    }

    const platform = ncUrl ? 'nowcoder' : 'xiaohongshu';
    const settings = this.db.getSettings();

    try {
      this.emit({
        runId,
        stage: 'fetching',
        platform,
        message: `正在抓取${platform === 'nowcoder' ? '牛客' : '小红书'}帖子内容…`,
      });

      const raw =
        platform === 'nowcoder'
          ? await fetchNowcoderPost(targetUrl)
          : await fetchXiaohongshuNote(targetUrl);

      this.emit({
        runId,
        stage: 'organizing',
        platform,
        message: raw.imageDataUrls?.length
          ? `检测到 ${raw.imageDataUrls.length} 张图片，正在识图并拆分八股与项目题…`
          : '正在清洗并拆分八股与项目题…',
      });

      const organized = await organizeRawPost(raw, settings);
      if (!organized.structured.isValidInterview) {
        return {
          ok: false,
          message: `未能入库：${organized.structured.rejectReason || '帖子中未检测到有效面试题'}`,
        };
      }

      const existing = this.db.findInterviewByPlatformPost(raw.platform, raw.postId);
      const record = this.persistStructuredRecord({
        raw,
        structured: organized.structured,
        organizerMode: organized.mode,
        existingId: existing?.id,
        previousFilePath: existing?.filePath,
      });

      this.db.saveCrawlRun({
        id: runId,
        trigger: 'single-url',
        startedAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
        status: 'success',
        scannedCount: 1,
        duplicateCount: existing ? 1 : 0,
        filteredCount: 0,
        savedCount: 1,
        warnings: [],
      });

      this.emit({ runId, stage: 'done', message: `已整理并保存：${record.title}` });
      return {
        ok: true,
        message: existing ? '已重新整理并更新本地 Markdown 文件' : '已成功整理并保存为单篇 Markdown 文件',
        record,
      };
    } catch (err) {
      if (err instanceof PlatformAuthError) {
        this.emit({ runId, stage: 'error', message: err.message });
        return { ok: false, message: err.message, needsAuthPlatform: err.platform };
      }
      const msg = err instanceof Error ? err.message : String(err);
      this.emit({ runId, stage: 'error', message: msg });
      return { ok: false, message: `抓取或整理失败：${msg}` };
    }
  }

  async importRawText(payload: {
    title: string;
    content: string;
    sourceUrl?: string;
    categoryHint?: RecruitmentCategory;
    trackHint?: TrackDirection;
  }): Promise<{ ok: boolean; message: string; record?: InterviewRecord }> {
    const runId = crypto.randomUUID();
    const settings = this.db.getSettings();
    const content = payload.content.trim();
    if (content.length < 20) {
      return { ok: false, message: '请输入至少 20 个字的面经内容' };
    }

    const postId = `manual_${crypto.createHash('sha1').update(`${payload.title}:${content}`).digest('hex').slice(0, 12)}`;
    const raw: RawPostInput = {
      platform: 'manual',
      postId,
      url: payload.sourceUrl?.trim() || '',
      title: payload.title.trim() || '手动粘贴面经',
      content,
      publishDate: new Date().toISOString().slice(0, 10),
    };

    try {
      this.emit({ runId, stage: 'organizing', platform: 'manual', message: '正在拆分八股与项目题…' });
      const organized = await organizeRawPost(raw, settings);
      if (payload.categoryHint && organized.structured.category === '待分类') {
        organized.structured.category = payload.categoryHint;
      }
      if (payload.trackHint && payload.trackHint !== '待分类' && organized.structured.track === '待分类') {
        organized.structured.track = payload.trackHint;
      }

      if (!organized.structured.isValidInterview) {
        return {
          ok: false,
          message: `未检测到有效面试题：${organized.structured.rejectReason || '请检查内容是否包含面试提问'}`,
        };
      }

      const record = this.persistStructuredRecord({
        raw,
        structured: organized.structured,
        organizerMode: organized.mode,
      });

      this.db.saveCrawlRun({
        id: runId,
        trigger: 'manual-text',
        startedAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
        status: 'success',
        scannedCount: 1,
        duplicateCount: 0,
        filteredCount: 0,
        savedCount: 1,
        warnings: [],
      });

      this.emit({ runId, stage: 'done', message: `已整理保存：${record.title}` });
      return { ok: true, message: '整理完成并已生成单篇 Markdown 文件', record };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.emit({ runId, stage: 'error', message: msg });
      return { ok: false, message: `整理失败：${msg}` };
    }
  }

  rerenderAllMarkdown(): { updated: number } {
    const settings = this.db.getSettings();
    const records = this.db.listInterviews();
    let updated = 0;

    for (const rec of records) {
      const { filePath } = writeInterviewMarkdownFile({
        id: rec.id,
        outputDir: settings.outputDir,
        layout: settings.directoryLayout,
        platform: rec.platform,
        postId: rec.postId,
        sourceUrl: rec.sourceUrl,
        createdAt: rec.createdAt,
        organizerMode: rec.organizerMode,
        structured: rec.structured,
        projectPolicy: settings.projectPolicy,
        previousFilePath: rec.filePath,
      });
      if (filePath !== rec.filePath) {
        this.db.upsertInterview({ ...rec, filePath });
      }
      updated += 1;
    }

    return { updated };
  }

  importDemoSamples(): { imported: number } {
    let imported = 0;
    for (const sample of DEMO_SAMPLES) {
      const existing = this.db.findInterviewByPlatformPost(sample.platform, sample.postId);
      if (existing) continue;
      this.persistStructuredRecord({
        raw: {
          platform: sample.platform,
          postId: sample.postId,
          url: sample.sourceUrl,
          title: sample.rawTitle,
          content: '',
          publishDate: sample.structured.publishDate,
        },
        structured: sample.structured,
        organizerMode: 'agy-cli',
      });
      imported += 1;
    }
    return { imported };
  }
}
