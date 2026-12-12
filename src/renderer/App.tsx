import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AppSettings,
  CrawlProgressEvent,
  CrawlRunSummary,
  InterviewProgressPatch,
  InterviewRecord,
  LibraryFilter,
  LibraryStats,
  MasterGuideProgressPatch,
  MasterUnitProgress,
  PlatformAuthStatus,
  RangeExploreRequest,
  RecruitmentCategory,
  StudyStatus,
  ThemeMode,
  TrackDirection,
} from '../shared/types';
import { computeMasterGuideStats, findMasterUnit } from '../shared/masterGuideData';
import { Sidebar, type NavTab } from './components/Sidebar';
import { ToastStack, type ToastMessage } from './components/Toast';
import { Icon } from './components/Icon';
import { LibraryView } from './views/LibraryView';
import { MasterGuideView } from './views/MasterGuideView';
import { CollectorView } from './views/CollectorView';
import { AccountsView } from './views/AccountsView';
import { SettingsView } from './views/SettingsView';

const EMPTY_STATS: LibraryStats = {
  total: 0,
  internship: 0,
  autumn: 0,
  javaTrack: 0,
  agentTrack: 0,
  todaySaved: 0,
  companies: [],
};

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<NavTab>('library');
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [nextRunText, setNextRunText] = useState('每日 21:30');
  const [authStatuses, setAuthStatuses] = useState<PlatformAuthStatus[]>([]);
  const [records, setRecords] = useState<InterviewRecord[]>([]);
  const [allRecords, setAllRecords] = useState<InterviewRecord[]>([]);
  const recordsRef = useRef<InterviewRecord[]>([]);
  recordsRef.current = records;
  const [masterProgress, setMasterProgress] = useState<Record<string, MasterUnitProgress>>({});
  const masterProgressRef = useRef<Record<string, MasterUnitProgress>>({});
  masterProgressRef.current = masterProgress;
  const masterUpdateSeqRef = useRef<Map<string, number>>(new Map());
  const [stats, setStats] = useState<LibraryStats>(EMPTY_STATS);
  const [filter, setFilter] = useState<LibraryFilter>({ category: '全部', track: '全部' });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [markdownContent, setMarkdownContent] = useState('');
  const [runs, setRuns] = useState<CrawlRunSummary[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [progress, setProgress] = useState<CrawlProgressEvent | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((type: ToastMessage['type'], text: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const refreshLibrary = useCallback(
    async (nextFilter: LibraryFilter = filter, preferId?: string) => {
      const [list, fullList, st] = await Promise.all([
        window.mianjingAPI.listInterviews(nextFilter),
        window.mianjingAPI.listInterviews({ category: '全部', track: '全部' }),
        window.mianjingAPI.getLibraryStats(),
      ]);
      setRecords(list);
      setAllRecords(fullList);
      setStats(st);
      setSelectedId((prev) => {
        if (preferId && list.some((x) => x.id === preferId)) return preferId;
        if (prev && list.some((x) => x.id === prev)) return prev;
        return list[0]?.id ?? null;
      });
    },
    [filter]
  );

  const refreshMeta = useCallback(async () => {
    const [cfg, info, auth, runList, running, masterProg] = await Promise.all([
      window.mianjingAPI.getSettings(),
      window.mianjingAPI.getAppInfo(),
      window.mianjingAPI.getAuthStatuses(),
      window.mianjingAPI.getCrawlRuns(20),
      window.mianjingAPI.isSyncRunning(),
      window.mianjingAPI.getMasterProgress(),
    ]);
    setSettings(cfg);
    document.documentElement.setAttribute('data-theme', cfg.theme || 'light');
    setNextRunText(info.nextRunText);
    setAuthStatuses(auth);
    setRuns(runList);
    setIsSyncing(running);
    setMasterProgress(masterProg);
  }, []);

  // Initial load
  useEffect(() => {
    void (async () => {
      await refreshMeta();
      await refreshLibrary({ category: '全部', track: '全部' });
    })();
  }, [refreshMeta, refreshLibrary]);

  // Subscribe to live crawl progress
  useEffect(() => {
    const unsub = window.mianjingAPI.onCrawlProgress((evt) => {
      setProgress(evt);
      if (evt.stage === 'done' || evt.stage === 'error') {
        setIsSyncing(false);
        void refreshLibrary();
        void refreshMeta();
      }
    });
    return unsub;
  }, [refreshLibrary, refreshMeta]);

  // Reload list when filter changes
  useEffect(() => {
    void refreshLibrary(filter);
  }, [filter, refreshLibrary]);

  // Load selected markdown file
  useEffect(() => {
    if (!selectedId) {
      setMarkdownContent('');
      return;
    }
    let cancelled = false;
    void (async () => {
      const data = await window.mianjingAPI.readInterviewMarkdown(selectedId);
      if (!cancelled && data) {
        setMarkdownContent(data.markdown);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [selectedId, settings?.projectPolicy, settings?.directoryLayout]);

  const handleChangeTheme = async (theme: ThemeMode) => {
    document.documentElement.setAttribute('data-theme', theme);
    const updated = await window.mianjingAPI.saveSettings({ theme });
    setSettings(updated);
  };

  const handleRunDailySync = async () => {
    if (isSyncing) return;
    setIsSyncing(true);
    try {
      const run = await window.mianjingAPI.runDailySync('manual');
      await refreshLibrary();
      await refreshMeta();
      if (run.status === 'failed') {
        pushToast('error', `同步异常：${run.errorMessage || '请检查网络连接'}`);
      } else if (run.warnings.length > 0 && run.savedCount === 0) {
        pushToast('info', run.warnings[0]);
      } else {
        pushToast(
          'success',
          `同步完成：新入库 ${run.savedCount} 篇，去重 ${run.duplicateCount} 篇，过滤水贴 ${run.filteredCount} 篇`
        );
      }
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    } finally {
      setIsSyncing(false);
    }
  };

  const handleExploreDateRange = async (request: RangeExploreRequest) => {
    if (isSyncing) return;
    setIsSyncing(true);
    try {
      const run = await window.mianjingAPI.exploreByDateRange(request);
      await refreshLibrary();
      await refreshMeta();
      if (run.status === 'failed') {
        pushToast('error', `探索异常：${run.errorMessage || '请检查网络连接'}`);
      } else if (run.warnings.length > 0 && run.savedCount === 0) {
        pushToast('info', run.warnings[0]);
      } else {
        pushToast(
          'success',
          `时段探索完成（${request.startDate} ~ ${request.endDate}）：新入库 ${run.savedCount} 篇，去重 ${run.duplicateCount} 篇，过滤 ${run.filteredCount} 篇`
        );
      }
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    } finally {
      setIsSyncing(false);
    }
  };

  const handleCancelActiveCrawl = async () => {
    const ok = await window.mianjingAPI.cancelActiveCrawl();
    if (ok) {
      pushToast('info', '正在停止当前任务，已整理完成的面经将全部保留…');
    }
  };

  const handleImportUrl = async (rawInput: string) => {
    const res = await window.mianjingAPI.importSingleUrl(rawInput);
    if (res.ok && res.record) {
      pushToast('success', res.message);
      await refreshLibrary(filter, res.record.id);
      await refreshMeta();
      setActiveTab('library');
    } else {
      pushToast('error', res.message);
      if (res.needsAuthPlatform) {
        setActiveTab('accounts');
      }
    }
  };

  const handleImportRawText = async (payload: {
    title: string;
    content: string;
    sourceUrl?: string;
    categoryHint?: RecruitmentCategory;
    trackHint?: TrackDirection;
  }) => {
    const res = await window.mianjingAPI.importRawText(payload);
    if (res.ok && res.record) {
      pushToast('success', res.message);
      await refreshLibrary(filter, res.record.id);
      await refreshMeta();
      setActiveTab('library');
    } else {
      pushToast('error', res.message);
    }
  };

  const handleToggleFlag = async (id: string, flag: 'starred' | 'reviewed') => {
    const updated = await window.mianjingAPI.toggleInterviewFlag(id, flag);
    if (updated) {
      setRecords((prev) => prev.map((r) => (r.id === id ? updated : r)));
    }
  };

  const handleUpdateProgress = async (id: string, patch: InterviewProgressPatch) => {
    // Optimistically apply locally first so rapid checkbox clicks never race
    const current = recordsRef.current.find((r) => r.id === id);
    if (current) {
      let nextStatus = current.studyStatus;
      let nextPct = current.completionPercent;
      let nextChecked = current.checkedQuestions;
      if (Array.isArray(patch.checkedQuestions)) {
        nextChecked = Array.from(new Set(patch.checkedQuestions));
        const total = Math.max(1, current.baguCount + current.codingCount);
        nextPct = Math.min(100, Math.round((nextChecked.length / total) * 100));
        nextStatus = nextPct === 0 ? 'unread' : nextPct >= 100 ? 'done' : 'reading';
      }
      if (typeof patch.completionPercent === 'number') {
        nextPct = Math.min(100, Math.max(0, Math.round(patch.completionPercent)));
        if (!patch.studyStatus) {
          nextStatus = nextPct === 0 ? 'unread' : nextPct >= 100 ? 'done' : 'reading';
        }
        if (nextPct === 0) nextChecked = [];
      }
      if (patch.studyStatus) {
        nextStatus = patch.studyStatus;
        if (patch.completionPercent === undefined && !Array.isArray(patch.checkedQuestions)) {
          if (nextStatus === 'done') nextPct = 100;
          else if (nextStatus === 'unread') {
            nextPct = 0;
            nextChecked = [];
          } else if (nextPct === 0 || nextPct === 100) {
            nextPct = 50;
          }
        }
      }
      const optimistic: InterviewRecord = {
        ...current,
        studyStatus: nextStatus,
        completionPercent: nextPct,
        checkedQuestions: nextChecked,
        reviewed: nextStatus === 'done',
      };
      recordsRef.current = recordsRef.current.map((r) => (r.id === id ? optimistic : r));
      setRecords(recordsRef.current);
    }

    const updated = await window.mianjingAPI.updateInterviewProgress(id, patch);
    if (updated) {
      setRecords((prev) => prev.map((r) => (r.id === id ? updated : r)));
      setAllRecords((prev) => prev.map((r) => (r.id === id ? updated : r)));
    }
  };

  const handleUpdateMasterProgress = async (
    unitId: string,
    patch: MasterGuideProgressPatch
  ) => {
    const prev = masterProgressRef.current[unitId] ?? {
      unitId,
      status: 'unread' as StudyStatus,
      checkedQuestionIds: [],
      starred: false,
      note: '',
      updatedAt: '',
    };
    const unit = findMasterUnit(unitId);
    const allIds = unit ? unit.questions.map((q) => q.id) : [];

    let nextStatus: StudyStatus = prev.status;
    let nextChecked = prev.checkedQuestionIds;

    if (Array.isArray(patch.checkedQuestionIds)) {
      nextChecked = Array.from(new Set(patch.checkedQuestionIds));
      if (!patch.status) {
        if (nextChecked.length === 0) nextStatus = 'unread';
        else if (allIds.length > 0 && nextChecked.length >= allIds.length) nextStatus = 'done';
        else nextStatus = 'reading';
      }
    }
    if (patch.status) {
      nextStatus = patch.status;
      if (!Array.isArray(patch.checkedQuestionIds)) {
        if (nextStatus === 'done' && allIds.length > 0) nextChecked = [...allIds];
        else if (nextStatus === 'unread') nextChecked = [];
      }
    }

    const optimistic: MasterUnitProgress = {
      unitId,
      status: nextStatus,
      checkedQuestionIds: nextChecked,
      starred: typeof patch.starred === 'boolean' ? patch.starred : prev.starred,
      note: typeof patch.note === 'string' ? patch.note : prev.note,
      updatedAt: new Date().toISOString(),
    };

    const nextSeq = (masterUpdateSeqRef.current.get(unitId) ?? 0) + 1;
    masterUpdateSeqRef.current.set(unitId, nextSeq);

    const optimisticMap = { ...masterProgressRef.current, [unitId]: optimistic };
    masterProgressRef.current = optimisticMap;
    setMasterProgress(optimisticMap);

    const saved = await window.mianjingAPI.updateMasterProgress(unitId, patch);
    if (masterUpdateSeqRef.current.get(unitId) === nextSeq) {
      setMasterProgress((curr) => ({ ...curr, [unitId]: saved }));
    }
  };

  const handleExportMasterGuide = async () => {
    try {
      const { filePath } = await window.mianjingAPI.exportMasterGuideMarkdown();
      pushToast('success', `已同步导出总纲及学习进度：${filePath}`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    }
  };

  const handleJumpToInterview = async (recordId: string) => {
    if (recordsRef.current.some((r) => r.id === recordId)) {
      setSelectedId(recordId);
      setActiveTab('library');
      return;
    }
    const resetFilter: LibraryFilter = { category: '全部', track: '全部' };
    setFilter(resetFilter);
    await refreshLibrary(resetFilter, recordId);
    setActiveTab('library');
  };

  const masterStats = useMemo(() => computeMasterGuideStats(masterProgress), [masterProgress]);

  const handleDeleteRecord = async (id: string) => {
    const ok = await window.mianjingAPI.deleteInterview(id, true);
    if (ok) {
      pushToast('info', '已删除该面经记录及本地 Markdown 文件');
      await refreshLibrary();
    }
  };

  const handleImportDemos = async () => {
    const res = await window.mianjingAPI.importDemoSamples();
    if (res.imported > 0) {
      pushToast('success', `已导入 ${res.imported} 篇 Java 后端 + Agent 示例面经并生成本地 .md 文件`);
      await refreshLibrary();
    } else {
      pushToast('info', '示例面经已存在');
    }
  };

  const handleSaveSettings = async (next: AppSettings) => {
    const saved = await window.mianjingAPI.saveSettings(next);
    setSettings(saved);
    document.documentElement.setAttribute('data-theme', saved.theme);
    const info = await window.mianjingAPI.getAppInfo();
    setNextRunText(info.nextRunText);
    if (selectedId) {
      const refreshed = await window.mianjingAPI.readInterviewMarkdown(selectedId);
      if (refreshed) setMarkdownContent(refreshed.markdown);
    }
    pushToast('success', '设置已保存并同步到本地配置');
  };

  const handleTestModel = async (kind: 'text' | 'vision', draft: AppSettings) => {
    const cfg =
      kind === 'text'
        ? draft.textModel
        : draft.visionModel.reuseTextConfig
          ? {
              ...draft.textModel,
              model: draft.visionModel.model || draft.textModel.model,
            }
          : draft.visionModel;
    const res = await window.mianjingAPI.testModelConnection(cfg);
    pushToast(res.ok ? 'success' : 'error', res.message);
    return res;
  };

  const handleTestAgyCli = async (draft: AppSettings) => {
    const res = await window.mianjingAPI.testAgyCliConnection(draft.agyCli);
    pushToast(res.ok ? 'success' : 'error', res.message);
    return res;
  };

  return (
    <div className="app-shell">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        totalCount={stats.total}
        masterProgressText={`${masterStats.doneUnits}/${masterStats.totalUnits}`}
        isSyncing={isSyncing}
        authStatuses={authStatuses}
        nextRunText={nextRunText}
        theme={settings?.theme || 'light'}
        onChangeTheme={(t) => void handleChangeTheme(t)}
        onOpenLibraryFolder={() => {
          if (settings?.outputDir) {
            void window.mianjingAPI.revealInFolder(settings.outputDir);
          }
        }}
      />

      <main className="main-stage">
        {isSyncing && progress && activeTab !== 'collector' && (
          <div className="progress-strip">
            <Icon name="refresh" size={14} className="spin" />
            <span style={{ flex: 1 }}>{progress.message}</span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void handleCancelActiveCrawl()}
            >
              停止
            </button>
          </div>
        )}

        {activeTab === 'library' && (
          <LibraryView
            records={records}
            stats={stats}
            filter={filter}
            projectPolicy={settings?.projectPolicy || 'fold'}
            onFilterChange={setFilter}
            selectedId={selectedId}
            onSelectId={setSelectedId}
            markdownContent={markdownContent}
            isSyncing={isSyncing}
            onTriggerSync={() => void handleRunDailySync()}
            onImportDemos={() => void handleImportDemos()}
            onGoCollector={() => setActiveTab('collector')}
            onToggleFlag={(id, flag) => void handleToggleFlag(id, flag)}
            onUpdateProgress={(id, patch) => void handleUpdateProgress(id, patch)}
            onDeleteRecord={(id) => void handleDeleteRecord(id)}
          />
        )}

        {activeTab === 'master' && (
          <MasterGuideView
            allRecords={allRecords}
            progressMap={masterProgress}
            onUpdateProgress={(unitId, patch) => void handleUpdateMasterProgress(unitId, patch)}
            onExportMarkdown={handleExportMasterGuide}
            onJumpToInterview={(recordId) => void handleJumpToInterview(recordId)}
          />
        )}

        {activeTab === 'collector' && (
          <CollectorView
            stats={stats}
            runs={runs}
            isSyncing={isSyncing}
            progress={progress}
            nextRunText={nextRunText}
            onRunDailySync={() => void handleRunDailySync()}
            onExploreDateRange={handleExploreDateRange}
            onCancelActiveCrawl={handleCancelActiveCrawl}
            onImportUrl={handleImportUrl}
            onImportRawText={handleImportRawText}
            onGoAccounts={() => setActiveTab('accounts')}
          />
        )}

        {activeTab === 'accounts' && (
          <AccountsView
            statuses={authStatuses}
            onRefreshStatuses={async () => {
              const s = await window.mianjingAPI.getAuthStatuses();
              setAuthStatuses(s);
              pushToast('info', '已刷新平台连接状态');
            }}
            onOpenLogin={async (platform) => {
              const updated = await window.mianjingAPI.openPlatformLogin(platform);
              setAuthStatuses((prev) =>
                prev.map((item) => (item.platform === platform ? updated : item))
              );
              pushToast(
                updated.loggedIn ? 'success' : 'info',
                updated.loggedIn
                  ? `${platform === 'nowcoder' ? '牛客网' : '小红书'}登录态已保存`
                  : updated.detail
              );
            }}
            onClearSession={async (platform) => {
              const updated = await window.mianjingAPI.clearPlatformSession(platform);
              setAuthStatuses((prev) =>
                prev.map((item) => (item.platform === platform ? updated : item))
              );
              pushToast('info', `已清除${platform === 'nowcoder' ? '牛客网' : '小红书'}本地登录会话`);
            }}
          />
        )}

        {activeTab === 'settings' && settings && (
          <SettingsView
            settings={settings}
            onSaveSettings={handleSaveSettings}
            onTestModel={handleTestModel}
            onTestAgyCli={handleTestAgyCli}
          />
        )}
      </main>

      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
};
