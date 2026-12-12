import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import type {
  AgyCliConfig,
  AppSettings,
  InterviewProgressPatch,
  LibraryFilter,
  MasterGuideProgressPatch,
  ModelConfig,
  RangeExploreRequest,
  RecruitmentCategory,
  TrackDirection,
} from '../shared/types';
import { renderMasterGuideMarkdown } from '../shared/masterGuideData';
import { LocalDatabase } from './storage/database';
import { renderInterviewMarkdown } from './storage/markdownWriter';
import { testModelConnection } from './ai/organizer';
import { detectAgyCli, listAgyModels, testAgyCliConnection } from './ai/agyCli';
import { CrawlPipeline } from './connectors/pipeline';
import {
  clearPlatformSession,
  getPlatformAuthStatus,
  openPlatformLoginWindow,
  type AuthPlatform,
} from './connectors/sessionManager';
import { getNextRunDescription } from './scheduler/dailyScheduler';

export function registerIpcHandlers(params: {
  db: LocalDatabase;
  pipeline: CrawlPipeline;
  getMainWindow: () => BrowserWindow | null;
  onSettingsUpdated: (settings: AppSettings) => void;
}): void {
  const { db, pipeline, getMainWindow, onSettingsUpdated } = params;

  // ---------- Library ----------
  ipcMain.handle('library:list', (_e, filter?: LibraryFilter) => {
    return db.listInterviews(filter);
  });

  ipcMain.handle('library:stats', () => {
    return db.getLibraryStats();
  });

  ipcMain.handle('library:readMarkdown', (_e, id: string) => {
    const record = db.getInterviewById(id);
    if (!record) return null;
    if (record.filePath && fs.existsSync(record.filePath)) {
      const markdown = fs.readFileSync(record.filePath, 'utf-8');
      return { record, markdown };
    }
    const settings = db.getSettings();
    const markdown = renderInterviewMarkdown({
      id: record.id,
      platform: record.platform,
      sourceUrl: record.sourceUrl,
      createdAt: record.createdAt,
      organizerMode: record.organizerMode,
      structured: record.structured,
      projectPolicy: settings.projectPolicy,
    });
    return { record, markdown };
  });

  ipcMain.handle('library:toggleFlag', (_e, id: string, flag: 'starred' | 'reviewed') => {
    return db.toggleInterviewFlag(id, flag);
  });

  ipcMain.handle('library:updateProgress', (_e, id: string, patch: InterviewProgressPatch) => {
    return db.updateInterviewProgress(id, patch);
  });

  ipcMain.handle('library:delete', (_e, id: string, deleteFile: boolean) => {
    const removed = db.deleteInterview(id);
    if (!removed) return false;
    if (deleteFile && removed.filePath && fs.existsSync(removed.filePath)) {
      try {
        fs.unlinkSync(removed.filePath);
      } catch {
        // ignore fs unlink failure
      }
    }
    return true;
  });

  ipcMain.handle('library:openExternalEditor', async (_e, filePath: string) => {
    if (filePath && fs.existsSync(filePath)) {
      await shell.openPath(filePath);
    }
  });

  ipcMain.handle('library:revealInFolder', (_e, filePath: string) => {
    if (filePath && fs.existsSync(filePath)) {
      shell.showItemInFolder(filePath);
    } else {
      const outDir = db.getSettings().outputDir;
      fs.mkdirSync(outDir, { recursive: true });
      void shell.openPath(outDir);
    }
  });

  ipcMain.handle('library:openExternalUrl', async (_e, url: string) => {
    if (/^https?:\/\//i.test(url)) {
      await shell.openExternal(url);
    }
  });

  ipcMain.handle('library:rerenderAll', () => {
    return pipeline.rerenderAllMarkdown();
  });

  ipcMain.handle('library:importDemoSamples', () => {
    return pipeline.importDemoSamples();
  });

  // ---------- Collector ----------
  ipcMain.handle('collector:runDailySync', (_e, trigger?: 'manual' | 'scheduled') => {
    return pipeline.runDailySync(trigger ?? 'manual');
  });

  ipcMain.handle('collector:exploreByDateRange', (_e, request: RangeExploreRequest) => {
    return pipeline.exploreByDateRange(request);
  });

  ipcMain.handle('collector:cancel', () => {
    return pipeline.cancelCurrentRun();
  });

  ipcMain.handle('collector:importSingleUrl', (_e, rawInput: string) => {
    return pipeline.importSingleUrl(rawInput);
  });

  ipcMain.handle(
    'collector:importRawText',
    (
      _e,
      payload: {
        title: string;
        content: string;
        sourceUrl?: string;
        categoryHint?: RecruitmentCategory;
        trackHint?: TrackDirection;
      }
    ) => {
      return pipeline.importRawText(payload);
    }
  );

  ipcMain.handle('collector:runs', (_e, limit?: number) => {
    return db.listCrawlRuns(limit ?? 20);
  });

  ipcMain.handle('collector:isRunning', () => {
    return pipeline.isRunning();
  });

  // ---------- Platform Auth ----------
  ipcMain.handle('auth:statuses', async () => {
    return Promise.all([
      getPlatformAuthStatus('nowcoder'),
      getPlatformAuthStatus('xiaohongshu'),
    ]);
  });

  ipcMain.handle('auth:openLogin', (_e, platform: AuthPlatform) => {
    return openPlatformLoginWindow(platform, getMainWindow());
  });

  ipcMain.handle('auth:clearSession', (_e, platform: AuthPlatform) => {
    return clearPlatformSession(platform);
  });

  // ---------- Settings & System ----------
  ipcMain.handle('settings:get', () => {
    return db.getSettings();
  });

  ipcMain.handle('settings:save', (_e, patch: Partial<AppSettings>) => {
    const prev = db.getSettings();
    const updated = db.saveSettings(patch);
    fs.mkdirSync(updated.outputDir, { recursive: true });
    onSettingsUpdated(updated);

    // If markdown formatting or output layout changed, update existing .md files automatically
    if (
      prev.projectPolicy !== updated.projectPolicy ||
      prev.directoryLayout !== updated.directoryLayout ||
      prev.outputDir !== updated.outputDir
    ) {
      pipeline.rerenderAllMarkdown();
    }
    return updated;
  });

  ipcMain.handle('settings:chooseOutputDir', async () => {
    const win = getMainWindow();
    const options: Electron.OpenDialogOptions = {
      title: '选择面经 Markdown 保存目录',
      properties: ['openDirectory', 'createDirectory'],
    };
    const res = win
      ? await dialog.showOpenDialog(win, options)
      : await dialog.showOpenDialog(options);
    if (res.canceled || res.filePaths.length === 0) return null;
    return res.filePaths[0];
  });

  ipcMain.handle('settings:testModel', (_e, config: ModelConfig) => {
    return testModelConnection(config);
  });

  ipcMain.handle('settings:detectAgyCli', (_e, customPath?: string) => {
    return detectAgyCli(customPath);
  });

  ipcMain.handle('settings:listAgyModels', (_e, customPath?: string) => {
    return listAgyModels(customPath);
  });

  ipcMain.handle('settings:testAgyCli', (_e, config: AgyCliConfig) => {
    return testAgyCliConnection(config);
  });

  ipcMain.handle('app:info', () => {
    const settings = db.getSettings();
    return {
      version: app.getVersion(),
      nextRunText: getNextRunDescription(settings, db.getLastDailyRunDate()),
      dataDir: app.getPath('userData'),
    };
  });

  // ---------- Master Guide ----------
  ipcMain.handle('master:getProgress', () => {
    return db.getAllMasterProgress();
  });

  ipcMain.handle(
    'master:updateProgress',
    (_e, unitId: string, patch: MasterGuideProgressPatch) => {
      return db.updateMasterProgress(unitId, patch);
    }
  );

  ipcMain.handle('master:exportMarkdown', () => {
    const settings = db.getSettings();
    fs.mkdirSync(settings.outputDir, { recursive: true });
    const progress = db.getAllMasterProgress();
    const markdown = renderMasterGuideMarkdown(progress);
    const filePath = path.join(settings.outputDir, '近90天后端与Agent高频八股母题总纲.md');
    fs.writeFileSync(filePath, markdown, 'utf-8');
    return { filePath };
  });
}
