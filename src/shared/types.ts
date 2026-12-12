export type Platform = 'nowcoder' | 'xiaohongshu' | 'manual';

export type RecruitmentCategory = '实习' | '秋招' | '待分类';

export type TrackDirection = 'Java后端' | 'Agent开发' | '待分类';

export type ProjectPolicy = 'fold' | 'strip';

export type DirectoryLayout = 'three-level' | 'flat';

export type ThemeMode = 'light' | 'dark' | 'warm';

export type StudyStatus = 'unread' | 'reading' | 'done';

export type AiEngineMode = 'agy-cli' | 'openai-api';

export type OrganizerMode = 'agy-cli' | 'llm' | 'heuristic';

export type AgyEffort = 'low' | 'medium' | 'high';

export interface AgyCliConfig {
  executablePath: string; // empty = auto-detect agy.exe
  model: string; // empty = CLI default model, e.g. gemini-4-hydrogen-low
  effort: AgyEffort;
  enableVision: boolean;
}

export interface AgyModelOption {
  id: string;
  label: string;
}

export interface AgyCliStatus {
  installed: boolean;
  executablePath: string;
  version: string;
  detail: string;
}

export interface BaguSection {
  domain: string;
  questions: string[];
}

export interface StructuredInterview {
  isValidInterview: boolean;
  rejectReason?: string;
  category: RecruitmentCategory;
  track: TrackDirection;
  secondaryTracks: TrackDirection[];
  company: string;
  department?: string;
  role: string;
  round: string;
  publishDate: string; // YYYY-MM-DD
  tags: string[];
  baguSections: BaguSection[];
  algorithms: string[];
  scenarios: string[];
  projectQuestions: string[];
  notes: string[];
}

export interface RawPostInput {
  platform: Platform;
  postId: string;
  url: string;
  title: string;
  content: string;
  author?: string;
  publishDate?: string;
  imageDataUrls?: string[];
  matchedKeyword?: string;
  companyHints?: string[];
  topicTags?: string[];
}

export interface InterviewRecord {
  id: string;
  platform: Platform;
  postId: string;
  sourceUrl: string;
  title: string;
  category: RecruitmentCategory;
  track: TrackDirection;
  secondaryTracks: TrackDirection[];
  company: string;
  department: string;
  role: string;
  round: string;
  publishDate: string;
  createdAt: string;
  tags: string[];
  baguCount: number;
  codingCount: number;
  projectCount: number;
  filePath: string;
  structured: StructuredInterview;
  organizerMode: OrganizerMode;
  rawTitle: string;
  starred: boolean;
  reviewed: boolean;
  studyStatus: StudyStatus;
  completionPercent: number; // 0..100
  checkedQuestions: string[];
}

export interface InterviewProgressPatch {
  studyStatus?: StudyStatus;
  completionPercent?: number;
  checkedQuestions?: string[];
}

export interface KeywordSubscription {
  id: string;
  keyword: string;
  trackHint: TrackDirection;
  categoryHint?: RecruitmentCategory;
  platforms: Array<'nowcoder' | 'xiaohongshu'>;
  enabled: boolean;
}

export interface ModelConfig {
  providerPreset: string;
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface VisionModelConfig extends ModelConfig {
  reuseTextConfig: boolean;
  enabled: boolean;
}

export interface AppSettings {
  outputDir: string;
  directoryLayout: DirectoryLayout;
  projectPolicy: ProjectPolicy;
  theme: ThemeMode;
  dailyScheduleEnabled: boolean;
  dailyScheduleTime: string; // HH:mm
  catchUpOnStartup: boolean;
  autoLaunch: boolean;
  minimizeToTray: boolean;
  maxPostsPerKeyword: number;
  nowcoderEnabled: boolean;
  xiaohongshuEnabled: boolean;
  subscriptions: KeywordSubscription[];
  aiEngine: AiEngineMode;
  agyCli: AgyCliConfig;
  textModel: ModelConfig;
  visionModel: VisionModelConfig;
}

export interface PlatformAuthStatus {
  platform: 'nowcoder' | 'xiaohongshu';
  loggedIn: boolean;
  checkedAt: string;
  detail: string;
  needsAction?: boolean;
}

export interface CrawlRunSummary {
  id: string;
  trigger: 'scheduled' | 'manual' | 'range-explore' | 'single-url' | 'manual-text';
  startedAt: string;
  finishedAt?: string;
  status: 'running' | 'success' | 'partial' | 'failed';
  scannedCount: number;
  duplicateCount: number;
  filteredCount: number;
  savedCount: number;
  warnings: string[];
  errorMessage?: string;
  rangeLabel?: string;
}

export interface RangeExploreRequest {
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  customKeywords?: string[]; // empty => use enabled subscriptions
  platforms: Array<'nowcoder' | 'xiaohongshu'>;
  maxPostsPerKeyword: number;
  trackHint?: TrackDirection;
  categoryHint?: RecruitmentCategory;
}

export interface CrawlProgressEvent {
  runId: string;
  stage: 'starting' | 'searching' | 'fetching' | 'organizing' | 'saving' | 'done' | 'error';
  platform?: Platform;
  message: string;
  current?: number;
  total?: number;
}

export interface LibraryFilter {
  search?: string;
  category?: RecruitmentCategory | '全部';
  track?: TrackDirection | '全部';
  platform?: Platform | '全部';
  company?: string;
  dateFrom?: string; // YYYY-MM-DD
  dateTo?: string; // YYYY-MM-DD
  studyStatus?: StudyStatus | '全部';
  onlyStarred?: boolean;
  onlyUnreviewed?: boolean;
}

export interface LibraryStats {
  total: number;
  internship: number;
  autumn: number;
  javaTrack: number;
  agentTrack: number;
  todaySaved: number;
  companies: Array<{ name: string; count: number }>;
}

export interface ModelPreset {
  id: string;
  name: string;
  baseUrl: string;
  defaultTextModel: string;
  defaultVisionModel: string;
  note: string;
}

export type MasterBattlefield = 'backend' | 'agent' | 'practice';

export interface MasterBackboneStep {
  title: string;
  detail: string;
}

export interface MasterQuestionItem {
  id: string;
  text: string;
  companies: string[];
}

export interface MasterUnit {
  id: string;
  code: string;
  domainId: string;
  battlefield: MasterBattlefield;
  title: string;
  priority: 'P0' | 'P1';
  heatLabel: string;
  companies: string[];
  masterQuestion: string;
  backbone: MasterBackboneStep[];
  questions: MasterQuestionItem[];
}

export interface MasterDomain {
  id: string;
  battlefield: MasterBattlefield;
  index: number;
  title: string;
  subtitle: string;
  linkedRecordDomains: string[];
  baselineCount: number;
  priority: 'P0' | 'P1';
  units: MasterUnit[];
}

export interface MasterUnitProgress {
  unitId: string;
  status: StudyStatus;
  checkedQuestionIds: string[];
  starred: boolean;
  note: string;
  updatedAt: string;
}

export interface MasterGuideProgressPatch {
  status?: StudyStatus;
  checkedQuestionIds?: string[];
  starred?: boolean;
  note?: string;
}

export interface MianjingAPI {
  // Library
  listInterviews: (filter?: LibraryFilter) => Promise<InterviewRecord[]>;
  getLibraryStats: () => Promise<LibraryStats>;
  readInterviewMarkdown: (id: string) => Promise<{ record: InterviewRecord; markdown: string } | null>;
  toggleInterviewFlag: (id: string, flag: 'starred' | 'reviewed') => Promise<InterviewRecord | null>;
  updateInterviewProgress: (
    id: string,
    patch: InterviewProgressPatch
  ) => Promise<InterviewRecord | null>;
  deleteInterview: (id: string, deleteFile: boolean) => Promise<boolean>;
  openInExternalEditor: (filePath: string) => Promise<void>;
  revealInFolder: (filePath: string) => Promise<void>;
  openExternalUrl: (url: string) => Promise<void>;
  rerenderAllMarkdown: () => Promise<{ updated: number }>;
  importDemoSamples: () => Promise<{ imported: number }>;

  // Collector
  runDailySync: (trigger?: 'manual' | 'scheduled') => Promise<CrawlRunSummary>;
  exploreByDateRange: (request: RangeExploreRequest) => Promise<CrawlRunSummary>;
  cancelActiveCrawl: () => Promise<boolean>;
  importSingleUrl: (rawInput: string) => Promise<{
    ok: boolean;
    message: string;
    record?: InterviewRecord;
    needsAuthPlatform?: 'nowcoder' | 'xiaohongshu';
  }>;
  importRawText: (payload: {
    title: string;
    content: string;
    sourceUrl?: string;
    categoryHint?: RecruitmentCategory;
    trackHint?: TrackDirection;
  }) => Promise<{ ok: boolean; message: string; record?: InterviewRecord }>;
  getCrawlRuns: (limit?: number) => Promise<CrawlRunSummary[]>;
  isSyncRunning: () => Promise<boolean>;
  onCrawlProgress: (listener: (event: CrawlProgressEvent) => void) => () => void;

  // Platform Auth
  getAuthStatuses: () => Promise<PlatformAuthStatus[]>;
  openPlatformLogin: (platform: 'nowcoder' | 'xiaohongshu') => Promise<PlatformAuthStatus>;
  clearPlatformSession: (platform: 'nowcoder' | 'xiaohongshu') => Promise<PlatformAuthStatus>;

  // Settings & System
  getSettings: () => Promise<AppSettings>;
  saveSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>;
  chooseOutputDir: () => Promise<string | null>;
  testModelConnection: (config: ModelConfig) => Promise<{ ok: boolean; message: string }>;
  detectAgyCli: (customPath?: string) => Promise<AgyCliStatus>;
  listAgyModels: (customPath?: string) => Promise<AgyModelOption[]>;
  testAgyCliConnection: (config: AgyCliConfig) => Promise<{ ok: boolean; message: string }>;
  getAppInfo: () => Promise<{ version: string; nextRunText: string; dataDir: string }>;

  // Master Guide
  getMasterProgress: () => Promise<Record<string, MasterUnitProgress>>;
  updateMasterProgress: (
    unitId: string,
    patch: MasterGuideProgressPatch
  ) => Promise<MasterUnitProgress>;
  exportMasterGuideMarkdown: () => Promise<{ filePath: string }>;
}
