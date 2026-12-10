import React, { useState } from 'react';
import type {
  CrawlProgressEvent,
  CrawlRunSummary,
  LibraryStats,
  RangeExploreRequest,
  RecruitmentCategory,
  TrackDirection,
} from '../../shared/types';
import { formatLocalYmd, subtractDaysYmd } from '../../shared/dateRange';
import { Icon } from '../components/Icon';

interface CollectorViewProps {
  stats: LibraryStats;
  runs: CrawlRunSummary[];
  isSyncing: boolean;
  progress: CrawlProgressEvent | null;
  nextRunText: string;
  onRunDailySync: () => void;
  onExploreDateRange: (request: RangeExploreRequest) => Promise<void>;
  onCancelActiveCrawl: () => Promise<void>;
  onImportUrl: (urlInput: string) => Promise<void>;
  onImportRawText: (payload: {
    title: string;
    content: string;
    sourceUrl?: string;
    categoryHint?: RecruitmentCategory;
    trackHint?: TrackDirection;
  }) => Promise<void>;
  onGoAccounts: () => void;
}

const TRIGGER_LABELS: Record<CrawlRunSummary['trigger'], string> = {
  scheduled: '每日定时',
  manual: '手动同步',
  'range-explore': '时段探索',
  'single-url': '单链接收录',
  'manual-text': '纯文本整理',
};

const RANGE_PRESETS = [
  { id: '3d', label: '近 3 天', days: 3 },
  { id: '7d', label: '近 7 天', days: 7 },
  { id: '14d', label: '近 14 天', days: 14 },
  { id: '30d', label: '近 30 天', days: 30 },
  { id: '90d', label: '近 90 天', days: 90 },
];

export const CollectorView: React.FC<CollectorViewProps> = ({
  stats,
  runs,
  isSyncing,
  progress,
  nextRunText,
  onRunDailySync,
  onExploreDateRange,
  onCancelActiveCrawl,
  onImportUrl,
  onImportRawText,
  onGoAccounts,
}) => {
  // Date-range Explorer state
  const [activePreset, setActivePreset] = useState<string>('7d');
  const [startDate, setStartDate] = useState<string>(() => subtractDaysYmd(7));
  const [endDate, setEndDate] = useState<string>(() => formatLocalYmd(new Date()));
  const [exploreKeywords, setExploreKeywords] = useState('');
  const [explorePlatforms, setExplorePlatforms] = useState<Array<'nowcoder' | 'xiaohongshu'>>([
    'nowcoder',
    'xiaohongshu',
  ]);
  const [exploreMaxPerKw, setExploreMaxPerKw] = useState<number>(15);
  const [exploreTrack, setExploreTrack] = useState<TrackDirection>('待分类');
  const [exploreCategory, setExploreCategory] = useState<RecruitmentCategory | ''>('');

  // Quick single-item import state
  const [importMode, setImportMode] = useState<'url' | 'text'>('url');
  const [urlInput, setUrlInput] = useState('');
  const [urlBusy, setUrlBusy] = useState(false);

  const [rawTitle, setRawTitle] = useState('');
  const [rawContent, setRawContent] = useState('');
  const [rawSourceUrl, setRawSourceUrl] = useState('');
  const [rawCategory, setRawCategory] = useState<RecruitmentCategory>('实习');
  const [rawTrack, setRawTrack] = useState<TrackDirection>('Java后端');
  const [textBusy, setTextBusy] = useState(false);

  const applyRangePreset = (presetId: string, days: number) => {
    setActivePreset(presetId);
    setStartDate(subtractDaysYmd(days));
    setEndDate(formatLocalYmd(new Date()));
  };

  const toggleExplorePlatform = (p: 'nowcoder' | 'xiaohongshu') => {
    setExplorePlatforms((prev) => {
      if (prev.includes(p)) {
        return prev.length > 1 ? prev.filter((x) => x !== p) : prev;
      }
      return [...prev, p];
    });
  };

  const handleExploreSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSyncing) return;
    const customKeywords = exploreKeywords
      .split(/[,，\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    await onExploreDateRange({
      startDate,
      endDate,
      customKeywords: customKeywords.length > 0 ? customKeywords : undefined,
      platforms: explorePlatforms,
      maxPostsPerKeyword: exploreMaxPerKw,
      trackHint: exploreTrack,
      categoryHint: exploreCategory || undefined,
    });
  };

  const handleUrlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim() || urlBusy) return;
    setUrlBusy(true);
    try {
      await onImportUrl(urlInput.trim());
      setUrlInput('');
    } finally {
      setUrlBusy(false);
    }
  };

  const handleTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawContent.trim() || textBusy) return;
    setTextBusy(true);
    try {
      await onImportRawText({
        title: rawTitle.trim(),
        content: rawContent.trim(),
        sourceUrl: rawSourceUrl.trim() || undefined,
        categoryHint: rawCategory,
        trackHint: rawTrack,
      });
      setRawTitle('');
      setRawContent('');
      setRawSourceUrl('');
    } finally {
      setTextBusy(false);
    }
  };

  return (
    <div className="page-scroll">
      <div className="page-container">
        <div className="page-header">
          <div>
            <h1 className="page-title">采集与时间段探索</h1>
            <p className="page-desc">
              既支持每日自动同步 1 次，也支持按指定时间段回溯探索牛客与小红书历史面经，或直接粘贴单条链接 / 原文整理。
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            disabled={isSyncing}
            onClick={onRunDailySync}
          >
            <Icon name="refresh" size={15} className={isSyncing ? 'spin' : undefined} />
            <span>{isSyncing ? '任务执行中…' : '立即同步今日面经'}</span>
          </button>
        </div>

        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-label">知识库总篇数</div>
            <div className="stat-value">{stats.total}</div>
          </div>
          <div className="stat-card">
            <div className="stat-label">今日新入库</div>
            <div className="stat-value" style={{ color: 'var(--accent)' }}>
              {stats.todaySaved}
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-label">Java后端 / Agent开发</div>
            <div className="stat-value">
              {stats.javaTrack} / {stats.agentTrack}
            </div>
          </div>
          <div className="stat-card">
            <div className="stat-label">下次自动同步</div>
            <div className="stat-value" style={{ fontSize: 16, marginTop: 8 }}>
              {nextRunText}
            </div>
          </div>
        </div>

        {progress && isSyncing && (
          <div className="callout">
            <Icon name="refresh" size={16} className="spin" />
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>正在执行采集 / 探索任务</div>
              <div>{progress.message}</div>
            </div>
            <button
              type="button"
              className="btn btn-sm btn-danger"
              onClick={() => void onCancelActiveCrawl()}
            >
              <Icon name="x" size={13} />
              <span>停止任务</span>
            </button>
          </div>
        )}

        {/* Date-Range Explorer Card */}
        <div className="card">
          <div className="row-between" style={{ marginBottom: 12 }}>
            <div>
              <h2 className="card-title">
                <Icon name="compass" size={15} />
                <span>时间段探索（历史回溯）</span>
              </h2>
              <p className="card-sub" style={{ marginBottom: 0 }}>
                定向拉取某段时间内的牛客与小红书面经（自动多页翻页/下拉加载，严格按发布时间筛选并去重）。
              </p>
            </div>
            <div className="segmented" role="group" aria-label="快捷时间段">
              {RANGE_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`segmented-item ${activePreset === p.id ? 'active' : ''}`}
                  onClick={() => applyRangePreset(p.id, p.days)}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleExploreSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="form-grid">
              <div className="form-field">
                <label className="form-label">发布时间范围</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input
                    type="date"
                    className="input"
                    value={startDate}
                    max={endDate}
                    onChange={(e) => {
                      setActivePreset('custom');
                      setStartDate(e.target.value);
                    }}
                  />
                  <span style={{ color: 'var(--text-muted)', flexShrink: 0 }}>至</span>
                  <input
                    type="date"
                    className="input"
                    value={endDate}
                    min={startDate}
                    onChange={(e) => {
                      setActivePreset('custom');
                      setEndDate(e.target.value);
                    }}
                  />
                </div>
              </div>

              <div className="form-field">
                <label className="form-label">探索范围与单词扫描上限</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <select
                    className="select"
                    value={exploreTrack}
                    onChange={(e) => setExploreTrack(e.target.value as TrackDirection)}
                  >
                    <option value="待分类">方向：自动识别</option>
                    <option value="Java后端">偏向 Java后端</option>
                    <option value="Agent开发">偏向 Agent开发（工程岗）</option>
                  </select>
                  <select
                    className="select"
                    value={exploreCategory}
                    onChange={(e) => setExploreCategory(e.target.value as RecruitmentCategory | '')}
                  >
                    <option value="">类别：全部</option>
                    <option value="实习">仅兜底标为实习</option>
                    <option value="秋招">仅兜底标为秋招</option>
                  </select>
                  <input
                    type="number"
                    className="input"
                    min={3}
                    max={40}
                    style={{ width: 78, textAlign: 'center', flexShrink: 0 }}
                    title="每个关键词最多扫描候选条数"
                    value={exploreMaxPerKw}
                    onChange={(e) =>
                      setExploreMaxPerKw(Math.min(40, Math.max(3, Number(e.target.value) || 15)))
                    }
                  />
                </div>
              </div>
            </div>

            <div className="form-field">
              <label className="form-label">定向探索关键词（可选，留空则使用“偏好设置”里全部已启用的订阅词）</label>
              <input
                type="text"
                className="input"
                placeholder="例如：字节 Java 实习 面经, 阿里 Agent 开发 秋招 面经（多个词用逗号分隔）"
                value={exploreKeywords}
                onChange={(e) => setExploreKeywords(e.target.value)}
              />
            </div>

            <div className="row-between">
              <div className="row-wrap">
                <span style={{ fontSize: 12.5, color: 'var(--text-secondary)', fontWeight: 500 }}>
                  来源平台：
                </span>
                <button
                  type="button"
                  className={`btn btn-sm ${explorePlatforms.includes('nowcoder') ? 'btn-primary' : ''}`}
                  onClick={() => toggleExplorePlatform('nowcoder')}
                >
                  牛客网
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${explorePlatforms.includes('xiaohongshu') ? 'btn-primary' : ''}`}
                  onClick={() => toggleExplorePlatform('xiaohongshu')}
                >
                  小红书
                </button>
                <span className="form-hint">
                  超出时段或已收录的帖子会自动跳过，不重复消耗 AI 额度
                </span>
              </div>

              <button
                type="submit"
                className="btn btn-primary"
                disabled={isSyncing || !startDate || !endDate || startDate > endDate}
              >
                <Icon name="compass" size={14} />
                <span>开始探索（{startDate} ~ {endDate}）</span>
              </button>
            </div>
          </form>
        </div>

        {/* Single-post Quick Import */}
        <div className="card">
          <div className="row-between" style={{ marginBottom: 14 }}>
            <div>
              <h2 className="card-title">
                <Icon name="sparkles" size={15} />
                <span>单篇快捷收录</span>
              </h2>
              <p className="card-sub" style={{ marginBottom: 0 }}>
                刷到高价值面经随时丢进来，自动剥离私人项目题、归类八股并生成本地独立 .md 文件（不生成答案）。
              </p>
            </div>

            <div className="segmented">
              <button
                type="button"
                className={`segmented-item ${importMode === 'url' ? 'active' : ''}`}
                onClick={() => setImportMode('url')}
              >
                粘贴帖子链接
              </button>
              <button
                type="button"
                className={`segmented-item ${importMode === 'text' ? 'active' : ''}`}
                onClick={() => setImportMode('text')}
              >
                粘贴纯文本面经
              </button>
            </div>
          </div>

          {importMode === 'url' ? (
            <form onSubmit={handleUrlSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', gap: 10 }}>
                <input
                  type="text"
                  className="input"
                  placeholder="粘贴牛客帖子链接，或直接粘贴小红书 App 复制的整段分享口令（含 xhslink.com / xiaohongshu.com）"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                />
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={urlBusy || !urlInput.trim()}
                >
                  <Icon name={urlBusy ? 'refresh' : 'download'} size={14} className={urlBusy ? 'spin' : undefined} />
                  <span>{urlBusy ? '整理中…' : '抓取并整理'}</span>
                </button>
              </div>
              <div className="form-hint">
                提示：小红书笔记如果是长图截图，系统会自动提取图片交给 Antigravity CLI 或视觉模型识图；若提示未登录请先在{' '}
                <button
                  type="button"
                  onClick={onGoAccounts}
                  style={{
                    border: 'none',
                    background: 'none',
                    padding: 0,
                    color: 'var(--accent)',
                    cursor: 'pointer',
                    font: 'inherit',
                    textDecoration: 'underline',
                  }}
                >
                  平台连接
                </button>{' '}
                扫码登录。
              </div>
            </form>
          ) : (
            <form onSubmit={handleTextSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="form-grid">
                <div className="form-field">
                  <label className="form-label">标题（可选，含公司/岗位更准）</label>
                  <input
                    type="text"
                    className="input"
                    placeholder="例如：字节跳动 Java后端暑期实习一面"
                    value={rawTitle}
                    onChange={(e) => setRawTitle(e.target.value)}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">原帖链接（可选）</label>
                  <input
                    type="text"
                    className="input"
                    placeholder="https://..."
                    value={rawSourceUrl}
                    onChange={(e) => setRawSourceUrl(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-grid">
                <div className="form-field">
                  <label className="form-label">兜底招聘类别（正文中识别不到时使用）</label>
                  <select
                    className="select"
                    value={rawCategory}
                    onChange={(e) => setRawCategory(e.target.value as RecruitmentCategory)}
                  >
                    <option value="实习">实习</option>
                    <option value="秋招">秋招</option>
                    <option value="待分类">待分类</option>
                  </select>
                </div>
                <div className="form-field">
                  <label className="form-label">兜底岗位方向</label>
                  <select
                    className="select"
                    value={rawTrack}
                    onChange={(e) => setRawTrack(e.target.value as TrackDirection)}
                  >
                    <option value="Java后端">Java后端</option>
                    <option value="Agent开发">Agent开发（工程岗）</option>
                    <option value="待分类">自动识别</option>
                  </select>
                </div>
              </div>

              <div className="form-field">
                <label className="form-label">原始面经内容</label>
                <textarea
                  className="textarea"
                  placeholder="把群里、牛客或小红书复制的原始面经贴到这里，点击一键清洗拆分八股与项目题…"
                  value={rawContent}
                  onChange={(e) => setRawContent(e.target.value)}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={textBusy || rawContent.trim().length < 20}
                >
                  <Icon name={textBusy ? 'refresh' : 'sparkles'} size={14} className={textBusy ? 'spin' : undefined} />
                  <span>{textBusy ? '正在整理…' : '拆分并生成 .md 文件'}</span>
                </button>
              </div>
            </form>
          )}
        </div>

        {/* History Table */}
        <div className="card">
          <h2 className="card-title">
            <Icon name="clock" size={15} />
            <span>最近采集与探索记录</span>
          </h2>
          <p className="card-sub">每次每日同步、时间段探索、单链接收录与纯文本整理的去重和入库统计。</p>

          {runs.length === 0 ? (
            <div style={{ padding: '20px 0', color: 'var(--text-muted)', textAlign: 'center' }}>
              暂无采集运行记录，可以点击上方「开始探索」拉取近 7 / 30 天面经，或直接粘贴一条链接开始。
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>时间</th>
                    <th>方式 / 时段</th>
                    <th>状态</th>
                    <th>扫描 / 去重 / 过滤 / 新入库</th>
                    <th>备注与提醒</th>
                  </tr>
                </thead>
                <tbody>
                  {runs.map((run) => (
                    <tr key={run.id}>
                      <td style={{ whiteSpace: 'nowrap', color: 'var(--text-secondary)' }}>
                        {new Date(run.startedAt).toLocaleString('zh-CN', { hour12: false })}
                      </td>
                      <td>
                        <div>{TRIGGER_LABELS[run.trigger]}</div>
                        {run.rangeLabel && (
                          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            {run.rangeLabel}
                          </div>
                        )}
                      </td>
                      <td>
                        <span
                          className={`pill ${
                            run.status === 'success'
                              ? 'pill-success'
                              : run.status === 'failed'
                                ? 'pill-danger'
                                : 'pill-warning'
                          }`}
                        >
                          {run.status === 'success'
                            ? '完成'
                            : run.status === 'running'
                              ? '运行中'
                              : run.status === 'partial'
                                ? '部分提醒'
                                : '异常'}
                        </span>
                      </td>
                      <td>
                        扫描 {run.scannedCount} · 去重 {run.duplicateCount} · 过滤 {run.filteredCount} ·{' '}
                        <strong style={{ color: 'var(--accent)' }}>入库 {run.savedCount}</strong>
                      </td>
                      <td style={{ color: 'var(--text-secondary)', maxWidth: 320 }}>
                        {run.errorMessage ? (
                          <span style={{ color: 'var(--danger)' }}>{run.errorMessage}</span>
                        ) : run.warnings.length > 0 ? (
                          run.warnings.slice(0, 2).join('；')
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
