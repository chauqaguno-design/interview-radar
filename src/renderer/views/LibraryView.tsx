import React, { useEffect, useRef, useState } from 'react';
import type {
  InterviewProgressPatch,
  InterviewRecord,
  LibraryFilter,
  LibraryStats,
  Platform,
  ProjectPolicy,
  RecruitmentCategory,
  StudyStatus,
  TrackDirection,
} from '../../shared/types';
import { formatLocalYmd, subtractDaysYmd } from '../../shared/dateRange';
import { Icon } from '../components/Icon';
import { MarkdownViewer } from '../components/MarkdownViewer';
import { StudyChecklistView } from '../components/StudyChecklistView';

const PLATFORM_NAMES: Record<Platform, string> = {
  nowcoder: '牛客',
  xiaohongshu: '小红书',
  manual: '手动录入',
};

const STUDY_STATUS_LABELS: Record<StudyStatus, string> = {
  unread: '未看',
  reading: '在看',
  done: '已完成',
};

interface LibraryViewProps {
  records: InterviewRecord[];
  stats: LibraryStats;
  filter: LibraryFilter;
  projectPolicy: ProjectPolicy;
  onFilterChange: (next: LibraryFilter) => void;
  selectedId: string | null;
  onSelectId: (id: string) => void;
  markdownContent: string;
  isSyncing: boolean;
  onTriggerSync: () => void;
  onImportDemos: () => void;
  onGoCollector: () => void;
  onToggleFlag: (id: string, flag: 'starred' | 'reviewed') => void;
  onUpdateProgress: (id: string, patch: InterviewProgressPatch) => void;
  onDeleteRecord: (id: string) => void;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  records,
  stats,
  filter,
  projectPolicy,
  onFilterChange,
  selectedId,
  onSelectId,
  markdownContent,
  isSyncing,
  onTriggerSync,
  onImportDemos,
  onGoCollector,
  onToggleFlag,
  onUpdateProgress,
  onDeleteRecord,
}) => {
  const [viewMode, setViewMode] = useState<'study' | 'markdown' | 'raw'>('study');
  const [datePreset, setDatePreset] = useState<string>('all');
  const searchRef = useRef<HTMLInputElement>(null);

  const activeRecord = records.find((r) => r.id === selectedId) || null;

  const handleDatePresetChange = (val: string) => {
    setDatePreset(val);
    if (val === 'all') {
      onFilterChange({ ...filter, dateFrom: undefined, dateTo: undefined });
    } else if (val === 'custom') {
      onFilterChange({
        ...filter,
        dateFrom: filter.dateFrom || subtractDaysYmd(14),
        dateTo: filter.dateTo || formatLocalYmd(new Date()),
      });
    } else {
      const days = Number(val);
      onFilterChange({
        ...filter,
        dateFrom: subtractDaysYmd(days),
        dateTo: formatLocalYmd(new Date()),
      });
    }
  };

  // Ctrl+K focuses search input
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const catValue = filter.category || '全部';
  const trackValue = filter.track || '全部';
  const studyFilterValue = filter.studyStatus || '全部';

  const handleToggleQuestion = (record: InterviewRecord, key: string) => {
    const current = new Set(record.checkedQuestions || []);
    if (current.has(key)) current.delete(key);
    else current.add(key);
    onUpdateProgress(record.id, { checkedQuestions: Array.from(current) });
  };

  return (
    <div className="library-shell">
      <div className="library-toolbar">
        <div className="search-box">
          <span className="search-icon">
            <Icon name="search" size={14} />
          </span>
          <input
            ref={searchRef}
            type="text"
            className="input"
            placeholder="搜公司、八股关键词、RAG / MySQL…"
            value={filter.search || ''}
            onChange={(e) => onFilterChange({ ...filter, search: e.target.value })}
          />
          <kbd className="search-kbd">Ctrl K</kbd>
        </div>

        <div className="segmented" role="group" aria-label="招聘类别筛选">
          {(['全部', '实习', '秋招'] as Array<RecruitmentCategory | '全部'>).map((cat) => (
            <button
              key={cat}
              type="button"
              className={`segmented-item ${catValue === cat ? 'active' : ''}`}
              onClick={() => onFilterChange({ ...filter, category: cat })}
            >
              {cat}
              {cat === '实习' && stats.internship > 0 ? ` (${stats.internship})` : ''}
              {cat === '秋招' && stats.autumn > 0 ? ` (${stats.autumn})` : ''}
            </button>
          ))}
        </div>

        <div className="segmented" role="group" aria-label="方向筛选">
          {(['全部', 'Java后端', 'Agent开发'] as Array<TrackDirection | '全部'>).map((tr) => (
            <button
              key={tr}
              type="button"
              className={`segmented-item ${trackValue === tr ? 'active' : ''}`}
              onClick={() => onFilterChange({ ...filter, track: tr })}
            >
              {tr}
            </button>
          ))}
        </div>

        <select
          className="select"
          style={{ width: 116, height: 34, padding: '4px 8px' }}
          aria-label="按公司筛选"
          value={filter.company || '全部'}
          onChange={(e) =>
            onFilterChange({
              ...filter,
              company: e.target.value === '全部' ? undefined : e.target.value,
            })
          }
        >
          <option value="全部">全部公司</option>
          {stats.companies.map((c) => (
            <option key={c.name} value={c.name}>
              {c.name} ({c.count})
            </option>
          ))}
        </select>

        <select
          className="select"
          style={{ width: 102, height: 34, padding: '4px 8px' }}
          aria-label="按发布时间筛选"
          value={datePreset}
          onChange={(e) => handleDatePresetChange(e.target.value)}
        >
          <option value="all">全部时间</option>
          <option value="7">近 7 天</option>
          <option value="14">近 14 天</option>
          <option value="30">近 30 天</option>
          <option value="90">近 90 天</option>
          <option value="custom">自定义时段</option>
        </select>

        {datePreset === 'custom' && (
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <input
              type="date"
              className="input"
              style={{ width: 128, height: 34, padding: '4px 7px', fontSize: 12 }}
              value={filter.dateFrom || ''}
              onChange={(e) =>
                onFilterChange({ ...filter, dateFrom: e.target.value || undefined })
              }
            />
            <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>~</span>
            <input
              type="date"
              className="input"
              style={{ width: 128, height: 34, padding: '4px 7px', fontSize: 12 }}
              value={filter.dateTo || ''}
              onChange={(e) =>
                onFilterChange({ ...filter, dateTo: e.target.value || undefined })
              }
            />
          </div>
        )}

        <select
          className="select"
          style={{ width: 96, height: 34, padding: '4px 8px' }}
          aria-label="按阅读进度筛选"
          value={studyFilterValue}
          onChange={(e) =>
            onFilterChange({
              ...filter,
              studyStatus: e.target.value as StudyStatus | '全部',
            })
          }
        >
          <option value="全部">全部进度</option>
          <option value="unread">未看</option>
          <option value="reading">在看</option>
          <option value="done">已完成</option>
        </select>

        <button
          type="button"
          className={`btn btn-icon ${filter.onlyStarred ? 'btn-primary' : ''}`}
          onClick={() => onFilterChange({ ...filter, onlyStarred: !filter.onlyStarred })}
          title="仅看星标收藏"
          aria-label="筛选星标收藏"
        >
          <Icon name="star" size={14} />
        </button>

        <button
          type="button"
          className="btn btn-primary btn-sm"
          style={{ marginLeft: 'auto' }}
          disabled={isSyncing}
          onClick={onTriggerSync}
        >
          <Icon name="refresh" size={14} className={isSyncing ? 'spin' : undefined} />
          <span>{isSyncing ? '正在同步…' : '立即同步'}</span>
        </button>
      </div>

      <div className="library-split">
        <section className="list-pane" aria-label="面经列表">
          <div className="list-pane-header">
            <span>共 {records.length} 篇面经</span>
            <span>今日新增 {stats.todaySaved} 篇</span>
          </div>

          {records.length === 0 ? (
            <div className="empty-state" style={{ padding: 24 }}>
              <div className="empty-icon-box">
                <Icon name="book" size={22} />
              </div>
              <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6 }}>
                {stats.total === 0 ? '还没有收录面经' : '当前筛选条件下无结果'}
              </div>
              <div style={{ fontSize: 12.5, marginBottom: 16 }}>
                {stats.total === 0
                  ? '可以先导入 2 篇 Java 后端 + Agent 开发示例面经查看效果，或立即去采集。'
                  : '尝试放宽类别、方向、进度或清空搜索词。'}
              </div>
              {stats.total === 0 ? (
                <div className="row-wrap" style={{ justifyContent: 'center' }}>
                  <button type="button" className="btn btn-primary btn-sm" onClick={onImportDemos}>
                    <Icon name="sparkles" size={14} />
                    <span>导入示例面经</span>
                  </button>
                  <button type="button" className="btn btn-sm" onClick={onGoCollector}>
                    <Icon name="download" size={14} />
                    <span>前往采集中心</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setDatePreset('all');
                    onFilterChange({ category: '全部', track: '全部', studyStatus: '全部' });
                  }}
                >
                  重置筛选条件
                </button>
              )}
            </div>
          ) : (
            <div className="list-scroll">
              {records.map((item) => {
                const isActive = item.id === selectedId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`interview-item ${isActive ? 'active' : ''}`}
                    onClick={() => onSelectId(item.id)}
                  >
                    <div className="row-between" style={{ alignItems: 'flex-start' }}>
                      <span className="interview-item-title">{item.title}</span>
                      <span style={{ display: 'inline-flex', gap: 5, flexShrink: 0, alignItems: 'center' }}>
                        {item.starred && (
                          <span style={{ color: 'var(--warning)' }} title="已收藏">
                            <Icon name="star" size={13} />
                          </span>
                        )}
                        <span
                          className={`pill ${
                            item.studyStatus === 'done'
                              ? 'pill-success'
                              : item.studyStatus === 'reading'
                                ? 'pill-intern'
                                : 'pill-neutral'
                          }`}
                        >
                          {item.studyStatus === 'reading'
                            ? `在看 ${item.completionPercent}%`
                            : STUDY_STATUS_LABELS[item.studyStatus]}
                        </span>
                      </span>
                    </div>

                    <div className="interview-item-meta">
                      <span
                        className={`pill ${
                          item.category === '实习'
                            ? 'pill-intern'
                            : item.category === '秋招'
                              ? 'pill-autumn'
                              : 'pill-neutral'
                        }`}
                      >
                        {item.category}
                      </span>
                      <span
                        className={`pill ${
                          item.track === 'Java后端'
                            ? 'pill-java'
                            : item.track === 'Agent开发'
                              ? 'pill-agent'
                              : 'pill-neutral'
                        }`}
                      >
                        {item.track}
                      </span>
                      {item.secondaryTracks.map((st) => (
                        <span
                          key={st}
                          className={`pill ${st === 'Agent开发' ? 'pill-agent' : 'pill-java'}`}
                        >
                          +{st}
                        </span>
                      ))}
                      <span className="pill pill-neutral">{PLATFORM_NAMES[item.platform]}</span>
                    </div>

                    <div className="interview-item-foot">
                      <span>
                        八股 {item.baguCount} · 手撕/场景 {item.codingCount}
                        {item.projectCount > 0 ? ` · 隔离项目 ${item.projectCount}` : ''}
                      </span>
                      <span>{item.publishDate}</span>
                    </div>

                    {item.completionPercent > 0 && (
                      <div className="card-progress-track" aria-hidden="true">
                        <div
                          className={`card-progress-fill ${item.studyStatus === 'done' ? 'done' : ''}`}
                          style={{ width: `${item.completionPercent}%` }}
                        />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section className="reader-pane" aria-label="面经正文阅读区">
          {!activeRecord ? (
            <div className="empty-state">
              <div className="empty-icon-box">
                <Icon name="file-text" size={22} />
              </div>
              <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6 }}>
                选择左侧一篇面经开始复习
              </div>
              <div style={{ fontSize: 12.5, maxWidth: 400 }}>
                每篇面经已按 Java 后端与 Agent 开发域拆分好纯问题八股清单，原作者私人项目题已隔离，并支持自己标记阅读状态、完成程度和逐题打勾。
              </div>
            </div>
          ) : (
            <>
              <div className="reader-topbar">
                <div className="row-wrap" style={{ minWidth: 0, flexWrap: 'nowrap', overflow: 'hidden' }}>
                  <span className="pill pill-neutral">{activeRecord.company}</span>
                  <span className="pill pill-neutral">{activeRecord.round}</span>
                  {activeRecord.tags.slice(0, 3).map((tag) => (
                    <span key={tag} className="pill pill-neutral">
                      #{tag}
                    </span>
                  ))}
                </div>

                <div className="row-wrap" style={{ flexShrink: 0 }}>
                  <div className="segmented" role="group" aria-label="阅读模式">
                    <button
                      type="button"
                      className={`segmented-item ${viewMode === 'study' ? 'active' : ''}`}
                      onClick={() => setViewMode('study')}
                    >
                      刷题勾选
                    </button>
                    <button
                      type="button"
                      className={`segmented-item ${viewMode === 'markdown' ? 'active' : ''}`}
                      onClick={() => setViewMode('markdown')}
                    >
                      纯阅读
                    </button>
                    <button
                      type="button"
                      className={`segmented-item ${viewMode === 'raw' ? 'active' : ''}`}
                      onClick={() => setViewMode('raw')}
                    >
                      源码
                    </button>
                  </div>

                  <button
                    type="button"
                    className="btn btn-icon"
                    style={{ color: activeRecord.starred ? 'var(--warning)' : undefined }}
                    onClick={() => onToggleFlag(activeRecord.id, 'starred')}
                    title={activeRecord.starred ? '取消星标' : '星标收藏'}
                    aria-label="切换星标"
                  >
                    <Icon name="star" size={14} />
                  </button>

                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void window.mianjingAPI.openInExternalEditor(activeRecord.filePath)}
                    title="使用本地默认编辑器（如 Obsidian / Typora）打开 .md 文件"
                  >
                    <Icon name="file-text" size={14} />
                    <span>打开 .md</span>
                  </button>

                  <button
                    type="button"
                    className="btn btn-icon"
                    onClick={() => void window.mianjingAPI.revealInFolder(activeRecord.filePath)}
                    title="在资源管理器中定位文件"
                    aria-label="在文件夹中定位"
                  >
                    <Icon name="folder" size={14} />
                  </button>

                  {activeRecord.sourceUrl && (
                    <button
                      type="button"
                      className="btn btn-icon"
                      onClick={() => void window.mianjingAPI.openExternalUrl(activeRecord.sourceUrl)}
                      title="在浏览器打开原帖"
                      aria-label="打开原帖"
                    >
                      <Icon name="external" size={14} />
                    </button>
                  )}

                  <button
                    type="button"
                    className="btn btn-icon btn-danger"
                    onClick={() => onDeleteRecord(activeRecord.id)}
                    title="删除该篇面经与本地文件"
                    aria-label="删除面经"
                  >
                    <Icon name="trash" size={14} />
                  </button>
                </div>
              </div>

              {/* Manual Study Status & Completion Progress Bar */}
              <div className="study-progress-bar">
                <div className="row-wrap">
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
                    阅读状态
                  </span>
                  <div className="segmented" role="group" aria-label="手动标记阅读状态">
                    {(['unread', 'reading', 'done'] as StudyStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        className={`segmented-item ${activeRecord.studyStatus === st ? 'active' : ''}`}
                        onClick={() => onUpdateProgress(activeRecord.id, { studyStatus: st })}
                      >
                        {STUDY_STATUS_LABELS[st]}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="progress-slider-group">
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                    完成程度
                  </span>
                  <input
                    type="range"
                    className="progress-range"
                    min={0}
                    max={100}
                    step={5}
                    aria-label="手动拖动完成程度"
                    value={activeRecord.completionPercent}
                    onChange={(e) =>
                      onUpdateProgress(activeRecord.id, {
                        completionPercent: Number(e.target.value),
                      })
                    }
                  />
                  <span className="progress-pct-text">{activeRecord.completionPercent}%</span>
                  <div className="row-wrap" style={{ gap: 4 }}>
                    {[0, 25, 50, 75, 100].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        className={`pct-chip ${activeRecord.completionPercent === pct ? 'active' : ''}`}
                        onClick={() =>
                          onUpdateProgress(activeRecord.id, { completionPercent: pct })
                        }
                      >
                        {pct}%
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="reader-scroll">
                <div className="reader-inner">
                  {viewMode === 'study' ? (
                    <StudyChecklistView
                      record={activeRecord}
                      projectPolicy={projectPolicy}
                      onToggleQuestion={(key) => handleToggleQuestion(activeRecord, key)}
                      onOpenExternalUrl={(url) => void window.mianjingAPI.openExternalUrl(url)}
                    />
                  ) : (
                    <MarkdownViewer
                      markdown={markdownContent}
                      showRaw={viewMode === 'raw'}
                      onOpenExternalUrl={(url) => void window.mianjingAPI.openExternalUrl(url)}
                    />
                  )}
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
};
