import { contextBridge, ipcRenderer } from 'electron';
import type {
  AgyCliConfig,
  AppSettings,
  CrawlProgressEvent,
  InterviewProgressPatch,
  LibraryFilter,
  MasterGuideProgressPatch,
  MianjingAPI,
  ModelConfig,
  RangeExploreRequest,
  RecruitmentCategory,
  TrackDirection,
} from '../shared/types';

const api: MianjingAPI = {
  // Library
  listInterviews: (filter?: LibraryFilter) => ipcRenderer.invoke('library:list', filter),
  getLibraryStats: () => ipcRenderer.invoke('library:stats'),
  readInterviewMarkdown: (id: string) => ipcRenderer.invoke('library:readMarkdown', id),
  toggleInterviewFlag: (id: string, flag: 'starred' | 'reviewed') =>
    ipcRenderer.invoke('library:toggleFlag', id, flag),
  updateInterviewProgress: (id: string, patch: InterviewProgressPatch) =>
    ipcRenderer.invoke('library:updateProgress', id, patch),
  deleteInterview: (id: string, deleteFile: boolean) =>
    ipcRenderer.invoke('library:delete', id, deleteFile),
  openInExternalEditor: (filePath: string) =>
    ipcRenderer.invoke('library:openExternalEditor', filePath),
  revealInFolder: (filePath: string) => ipcRenderer.invoke('library:revealInFolder', filePath),
  openExternalUrl: (url: string) => ipcRenderer.invoke('library:openExternalUrl', url),
  rerenderAllMarkdown: () => ipcRenderer.invoke('library:rerenderAll'),
  importDemoSamples: () => ipcRenderer.invoke('library:importDemoSamples'),

  // Collector
  runDailySync: (trigger?: 'manual' | 'scheduled') =>
    ipcRenderer.invoke('collector:runDailySync', trigger),
  exploreByDateRange: (request: RangeExploreRequest) =>
    ipcRenderer.invoke('collector:exploreByDateRange', request),
  cancelActiveCrawl: () => ipcRenderer.invoke('collector:cancel'),
  importSingleUrl: (rawInput: string) => ipcRenderer.invoke('collector:importSingleUrl', rawInput),
  importRawText: (payload: {
    title: string;
    content: string;
    sourceUrl?: string;
    categoryHint?: RecruitmentCategory;
    trackHint?: TrackDirection;
  }) => ipcRenderer.invoke('collector:importRawText', payload),
  getCrawlRuns: (limit?: number) => ipcRenderer.invoke('collector:runs', limit),
  isSyncRunning: () => ipcRenderer.invoke('collector:isRunning'),
  onCrawlProgress: (listener: (event: CrawlProgressEvent) => void) => {
    const wrapped = (_event: Electron.IpcRendererEvent, data: CrawlProgressEvent) => {
      listener(data);
    };
    ipcRenderer.on('collector:progress', wrapped);
    return () => {
      ipcRenderer.removeListener('collector:progress', wrapped);
    };
  },

  // Platform Auth
  getAuthStatuses: () => ipcRenderer.invoke('auth:statuses'),
  openPlatformLogin: (platform: 'nowcoder' | 'xiaohongshu') =>
    ipcRenderer.invoke('auth:openLogin', platform),
  clearPlatformSession: (platform: 'nowcoder' | 'xiaohongshu') =>
    ipcRenderer.invoke('auth:clearSession', platform),

  // Settings & System
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (patch: Partial<AppSettings>) => ipcRenderer.invoke('settings:save', patch),
  chooseOutputDir: () => ipcRenderer.invoke('settings:chooseOutputDir'),
  testModelConnection: (config: ModelConfig) => ipcRenderer.invoke('settings:testModel', config),
  detectAgyCli: (customPath?: string) => ipcRenderer.invoke('settings:detectAgyCli', customPath),
  listAgyModels: (customPath?: string) => ipcRenderer.invoke('settings:listAgyModels', customPath),
  testAgyCliConnection: (config: AgyCliConfig) =>
    ipcRenderer.invoke('settings:testAgyCli', config),
  getAppInfo: () => ipcRenderer.invoke('app:info'),

  // Master Guide
  getMasterProgress: () => ipcRenderer.invoke('master:getProgress'),
  updateMasterProgress: (unitId: string, patch: MasterGuideProgressPatch) =>
    ipcRenderer.invoke('master:updateProgress', unitId, patch),
  exportMasterGuideMarkdown: () => ipcRenderer.invoke('master:exportMarkdown'),
};

contextBridge.exposeInMainWorld('mianjingAPI', api);
