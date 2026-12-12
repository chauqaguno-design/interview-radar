import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  InterviewRecord,
  MasterBattlefield,
  MasterDomain,
  MasterGuideProgressPatch,
  MasterUnit,
  MasterUnitProgress,
  StudyStatus,
} from '../../shared/types';
import {
  ALL_MASTER_UNITS,
  MASTER_GUIDE_DOMAINS,
  computeMasterGuideStats,
} from '../../shared/masterGuideData';
import { Icon } from '../components/Icon';

type BattlefieldFilter = 'all' | MasterBattlefield;
type ProgressFilter = 'all' | StudyStatus | 'starred';

interface MasterGuideViewProps {
  allRecords: InterviewRecord[];
  progressMap: Record<string, MasterUnitProgress>;
  onUpdateProgress: (unitId: string, patch: MasterGuideProgressPatch) => void;
  onExportMarkdown: () => Promise<void>;
  onJumpToInterview: (recordId: string) => void;
}

const BATTLEFIELD_META: Record<
  MasterBattlefield,
  { label: string; shortLabel: string; partLabel: string; accentClass: string; pillClass: string }
> = {
  backend: {
    label: '后端与 Java',
    shortLabel: '后端 / Java',
    partLabel: 'PART A · 后端与 Java 核心工程',
    accentClass: 'accent-backend',
    pillClass: 'pill-java',
  },
  agent: {
    label: 'AI Agent 工程',
    shortLabel: 'AI Agent',
    partLabel: 'PART B · AI Agent 与大模型应用',
    accentClass: 'accent-agent',
    pillClass: 'pill-agent',
  },
  practice: {
    label: '场景与手撕',
    shortLabel: '场景与手撕',
    partLabel: 'PART C · 高频场景设计与手撕实战',
    accentClass: 'accent-practice',
    pillClass: 'pill-autumn',
  },
};

const STATUS_LABEL: Record<StudyStatus, string> = {
  unread: '未学习',
  reading: '学习中',
  done: '已掌握',
};

function getNextStatus(current: StudyStatus): StudyStatus {
  if (current === 'unread') return 'reading';
  if (current === 'reading') return 'done';
  return 'unread';
}

function getUnitProgress(
  progressMap: Record<string, MasterUnitProgress>,
  unitId: string
): MasterUnitProgress {
  return (
    progressMap[unitId] ?? {
      unitId,
      status: 'unread',
      checkedQuestionIds: [],
      starred: false,
      note: '',
      updatedAt: '',
    }
  );
}

function unitMatchesSearch(domain: MasterDomain, unit: MasterUnit, q: string): boolean {
  if (!q) return true;
  const hay = [
    domain.title,
    domain.subtitle,
    unit.code,
    unit.title,
    unit.masterQuestion,
    unit.heatLabel,
    ...unit.companies,
    ...unit.backbone.map((b) => `${b.title} ${b.detail}`),
    ...unit.questions.map((item) => `${item.text} ${item.companies.join(' ')}`),
  ]
    .join(' ')
    .toLowerCase();
  return hay.includes(q);
}

export const MasterGuideView: React.FC<MasterGuideViewProps> = ({
  allRecords,
  progressMap,
  onUpdateProgress,
  onExportMarkdown,
  onJumpToInterview,
}) => {
  const [battlefield, setBattlefield] = useState<BattlefieldFilter>('all');
  const [statusFilter, setStatusFilter] = useState<ProgressFilter>('all');
  const [search, setSearch] = useState('');
  const [selectedUnitId, setSelectedUnitId] = useState<string>(
    ALL_MASTER_UNITS[0]?.id ?? 'mysql__1_1'
  );
  const [expandedDomainIds, setExpandedDomainIds] = useState<Record<string, boolean>>(() => {
    // Expand first 2 domains of Backend + first domain of Agent by default for immediate layered scan
    const init: Record<string, boolean> = {};
    for (const d of MASTER_GUIDE_DOMAINS) {
      init[d.id] = d.id === 'mysql' || d.id === 'redis' || d.id === 'agent-arch';
    }
    return init;
  });
  const [recallMode, setRecallMode] = useState(false);
  const [revealedSteps, setRevealedSteps] = useState<Record<number, boolean>>({});
  const [showAllLinked, setShowAllLinked] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [noteSaveState, setNoteSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [exporting, setExporting] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const readerScrollRef = useRef<HTMLDivElement>(null);
  const activeUnitRowRef = useRef<HTMLDivElement>(null);
  const noteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noteDirtyRef = useRef<{ unitId: string; value: string } | null>(null);

  const stats = useMemo(() => computeMasterGuideStats(progressMap), [progressMap]);

  // Compute live domain question counts & linked records from user's real DB
  const liveDomainStats = useMemo(() => {
    const map = new Map<
      string,
      { questionCount: number; matchedRecords: Array<{ record: InterviewRecord; hitCount: number }> }
    >();

    for (const domain of MASTER_GUIDE_DOMAINS) {
      let questionCount = 0;
      const matchedRecords: Array<{ record: InterviewRecord; hitCount: number }> = [];

      if (domain.battlefield === 'practice') {
        for (const rec of allRecords) {
          const cnt =
            (rec.structured.scenarios?.length || 0) + (rec.structured.algorithms?.length || 0);
          if (cnt > 0) {
            questionCount += cnt;
            matchedRecords.push({ record: rec, hitCount: cnt });
          }
        }
      } else {
        const targetSet = new Set(domain.linkedRecordDomains);
        for (const rec of allRecords) {
          let hits = 0;
          for (const sec of rec.structured.baguSections || []) {
            if (targetSet.has(sec.domain)) {
              hits += sec.questions.length;
            }
          }
          if (hits > 0) {
            questionCount += hits;
            matchedRecords.push({ record: rec, hitCount: hits });
          }
        }
      }

      matchedRecords.sort(
        (a, b) =>
          (a.record.company === '未知公司' ? 1 : 0) -
            (b.record.company === '未知公司' ? 1 : 0) ||
          b.hitCount - a.hitCount ||
          b.record.publishDate.localeCompare(a.record.publishDate)
      );
      map.set(domain.id, { questionCount, matchedRecords });
    }
    return map;
  }, [allRecords]);

  // Filtered domains and visible flat unit list
  const trimmedSearch = search.trim().toLowerCase();
  const isFiltering = trimmedSearch.length > 0 || statusFilter !== 'all';

  const filteredDomains = useMemo(() => {
    const out: Array<{ domain: MasterDomain; units: MasterUnit[] }> = [];
    for (const domain of MASTER_GUIDE_DOMAINS) {
      if (battlefield !== 'all' && domain.battlefield !== battlefield) continue;
      const units = domain.units.filter((unit) => {
        const prog = getUnitProgress(progressMap, unit.id);
        if (statusFilter === 'starred' && !prog.starred) return false;
        if (
          (statusFilter === 'unread' || statusFilter === 'reading' || statusFilter === 'done') &&
          prog.status !== statusFilter
        ) {
          return false;
        }
        return unitMatchesSearch(domain, unit, trimmedSearch);
      });
      if (units.length > 0) {
        out.push({ domain, units });
      }
    }
    return out;
  }, [battlefield, statusFilter, trimmedSearch, progressMap]);

  const visibleUnits = useMemo(
    () => filteredDomains.flatMap((g) => g.units),
    [filteredDomains]
  );

  // Ensure active unit stays valid when filters change
  useEffect(() => {
    if (visibleUnits.length > 0 && !visibleUnits.some((u) => u.id === selectedUnitId)) {
      setSelectedUnitId(visibleUnits[0].id);
    }
  }, [visibleUnits, selectedUnitId]);

  const activeUnit = useMemo(() => {
    return (
      visibleUnits.find((u) => u.id === selectedUnitId) ??
      ALL_MASTER_UNITS.find((u) => u.id === selectedUnitId) ??
      ALL_MASTER_UNITS[0]
    );
  }, [visibleUnits, selectedUnitId]);

  const activeDomain = useMemo(() => {
    return (
      MASTER_GUIDE_DOMAINS.find((d) => d.id === activeUnit.domainId) ??
      MASTER_GUIDE_DOMAINS[0]
    );
  }, [activeUnit]);

  const activeProgress = getUnitProgress(progressMap, activeUnit.id);
  const activeCheckedSet = useMemo(
    () => new Set(activeProgress.checkedQuestionIds),
    [activeProgress.checkedQuestionIds]
  );

  // Auto-expand the active unit's domain and keep it visible in the left tree
  useEffect(() => {
    setExpandedDomainIds((prev) =>
      prev[activeDomain.id] ? prev : { ...prev, [activeDomain.id]: true }
    );
    requestAnimationFrame(() => {
      activeUnitRowRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  }, [activeDomain.id, activeUnit.id]);

  // Reset per-step recall reveal & sync note draft on unit change
  useEffect(() => {
    // Flush any unsaved note from previous unit before switching
    if (noteTimerRef.current) {
      clearTimeout(noteTimerRef.current);
      noteTimerRef.current = null;
    }
    if (noteDirtyRef.current && noteDirtyRef.current.unitId !== activeUnit.id) {
      const pending = noteDirtyRef.current;
      noteDirtyRef.current = null;
      onUpdateProgress(pending.unitId, { note: pending.value });
    }
    setRevealedSteps({});
    setShowAllLinked(false);
    setNoteDraft(progressMap[activeUnit.id]?.note ?? '');
    setNoteSaveState('idle');
    if (readerScrollRef.current) {
      readerScrollRef.current.scrollTop = 0;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeUnit.id]);

  // Flush pending note on unmount
  useEffect(() => {
    return () => {
      if (noteTimerRef.current) {
        clearTimeout(noteTimerRef.current);
      }
      if (noteDirtyRef.current) {
        const pending = noteDirtyRef.current;
        noteDirtyRef.current = null;
        onUpdateProgress(pending.unitId, { note: pending.value });
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keyboard shortcut: '/' focuses search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Prev / Next navigation within visible units
  const activeVisibleIdx = visibleUnits.findIndex((u) => u.id === activeUnit.id);
  const prevUnit = activeVisibleIdx > 0 ? visibleUnits[activeVisibleIdx - 1] : null;
  const nextUnit =
    activeVisibleIdx >= 0 && activeVisibleIdx < visibleUnits.length - 1
      ? visibleUnits[activeVisibleIdx + 1]
      : null;

  // Linked real interviews for the active unit
  const activeLinkedRecords = useMemo(() => {
    if (activeUnit.code === 'C.1') {
      return allRecords
        .filter((r) => (r.structured.scenarios?.length || 0) > 0)
        .map((record) => ({ record, hitCount: record.structured.scenarios.length }))
        .sort(
          (a, b) =>
            b.hitCount - a.hitCount || b.record.publishDate.localeCompare(a.record.publishDate)
        );
    }
    if (activeUnit.code === 'C.2') {
      return allRecords
        .filter((r) => (r.structured.algorithms?.length || 0) > 0)
        .map((record) => ({ record, hitCount: record.structured.algorithms.length }))
        .sort(
          (a, b) =>
            b.hitCount - a.hitCount || b.record.publishDate.localeCompare(a.record.publishDate)
        );
    }
    return liveDomainStats.get(activeDomain.id)?.matchedRecords ?? [];
  }, [activeUnit.code, activeDomain.id, allRecords, liveDomainStats]);

  // Tree expansion helpers
  const allFilteredExpanded =
    filteredDomains.length > 0 &&
    filteredDomains.every((g) => Boolean(expandedDomainIds[g.domain.id]));

  const handleToggleAllDomains = () => {
    if (allFilteredExpanded) {
      const collapsed: Record<string, boolean> = {};
      for (const d of MASTER_GUIDE_DOMAINS) {
        collapsed[d.id] = d.id === activeDomain.id;
      }
      setExpandedDomainIds(collapsed);
    } else {
      const expanded: Record<string, boolean> = {};
      for (const d of MASTER_GUIDE_DOMAINS) {
        expanded[d.id] = true;
      }
      setExpandedDomainIds(expanded);
    }
  };

  const handleToggleQuestion = (questionId: string) => {
    const next = new Set(activeCheckedSet);
    if (next.has(questionId)) {
      next.delete(questionId);
    } else {
      next.add(questionId);
    }
    onUpdateProgress(activeUnit.id, { checkedQuestionIds: Array.from(next) });
  };

  const handleCheckAllQuestions = () => {
    onUpdateProgress(activeUnit.id, {
      status: 'done',
      checkedQuestionIds: activeUnit.questions.map((q) => q.id),
    });
  };

  const handleResetUnit = () => {
    onUpdateProgress(activeUnit.id, {
      status: 'unread',
      checkedQuestionIds: [],
    });
  };

  const handleNoteChange = (value: string) => {
    setNoteDraft(value);
    setNoteSaveState('saving');
    noteDirtyRef.current = { unitId: activeUnit.id, value };
    if (noteTimerRef.current) clearTimeout(noteTimerRef.current);
    noteTimerRef.current = setTimeout(() => {
      if (noteDirtyRef.current && noteDirtyRef.current.unitId === activeUnit.id) {
        const val = noteDirtyRef.current.value;
        noteDirtyRef.current = null;
        onUpdateProgress(activeUnit.id, { note: val });
        setNoteSaveState('saved');
      }
    }, 550);
  };

  const handleNoteBlur = () => {
    if (noteTimerRef.current) {
      clearTimeout(noteTimerRef.current);
      noteTimerRef.current = null;
    }
    if (noteDirtyRef.current && noteDirtyRef.current.unitId === activeUnit.id) {
      const val = noteDirtyRef.current.value;
      noteDirtyRef.current = null;
      onUpdateProgress(activeUnit.id, { note: val });
      setNoteSaveState('saved');
    }
  };

  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      await onExportMarkdown();
    } finally {
      setExporting(false);
    }
  };

  // Group filtered domains by battlefield for PART A / PART B / PART C section dividers
  const battlefieldSections = useMemo(() => {
    const order: MasterBattlefield[] = ['backend', 'agent', 'practice'];
    return order
      .map((bf) => ({
        battlefield: bf,
        meta: BATTLEFIELD_META[bf],
        groups: filteredDomains.filter((g) => g.domain.battlefield === bf),
      }))
      .filter((sec) => sec.groups.length > 0);
  }, [filteredDomains]);

  const activeBfMeta = BATTLEFIELD_META[activeUnit.battlefield];
  const checkedInUnit = activeUnit.questions.filter((q) => activeCheckedSet.has(q.id)).length;
  const unitPct =
    activeUnit.questions.length > 0
      ? Math.round((checkedInUnit / activeUnit.questions.length) * 100)
      : activeProgress.status === 'done'
        ? 100
        : 0;
  const revealedStepCount = activeUnit.backbone.filter((_, idx) => revealedSteps[idx]).length;

  return (
    <div className="master-shell">
      {/* Level 1: Top Header Bar — Battlefield Switcher + Progress Overview + Filters */}
      <header className="master-toolbar">
        <div className="master-toolbar-row">
          <div className="segmented" role="tablist" aria-label="知识战场切换">
            {(
              [
                { id: 'all', label: `全部母题`, count: stats.totalUnits },
                { id: 'backend', label: `后端与 Java`, count: stats.byBattlefield.backend.total },
                { id: 'agent', label: `AI Agent`, count: stats.byBattlefield.agent.total },
                { id: 'practice', label: `场景与手撕`, count: stats.byBattlefield.practice.total },
              ] as Array<{ id: BattlefieldFilter; label: string; count: number }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={battlefield === tab.id}
                className={`segmented-item ${battlefield === tab.id ? 'active' : ''}`}
                onClick={() => setBattlefield(tab.id)}
              >
                <span>{tab.label}</span>
                <span className="master-seg-count">{tab.count}</span>
              </button>
            ))}
          </div>

          <div className="master-progress-cluster">
            <div className="master-progress-pill" title="基于全部高频母题单元的实时掌握统计">
              <div className="master-progress-meta">
                <span>
                  已掌握 <strong>{stats.doneUnits}</strong>/{stats.totalUnits} 单元
                </span>
                <span className="master-dot-sep">·</span>
                <span>
                  真题自测 <strong>{stats.checkedQuestions}</strong>/{stats.totalQuestions}
                </span>
                <span className="master-pct-badge">{stats.overallPercent}%</span>
              </div>
              <div className="master-global-track">
                <div
                  className={`master-global-fill ${stats.overallPercent >= 100 ? 'done' : ''}`}
                  style={{ width: `${stats.overallPercent}%` }}
                />
              </div>
            </div>

            <button
              type="button"
              className="btn btn-sm"
              disabled={exporting}
              onClick={() => void handleExport()}
              title="将当前勾选进度与个人笔记同步导出为 Markdown 总纲文件"
            >
              <Icon name="download" size={14} />
              <span>{exporting ? '导出中…' : '导出总纲 .md'}</span>
            </button>
          </div>
        </div>

        <div className="master-toolbar-row master-filter-row">
          <div className="search-box master-search-box">
            <Icon name="search" size={14} className="search-icon" />
            <input
              ref={searchInputRef}
              type="text"
              className="input"
              placeholder="搜索领域、母题、真题或公司…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search ? (
              <button
                type="button"
                className="master-search-clear"
                aria-label="清空搜索"
                onClick={() => setSearch('')}
              >
                <Icon name="x" size={13} />
              </button>
            ) : (
              <kbd className="search-kbd">/</kbd>
            )}
          </div>

          <div className="segmented" role="group" aria-label="按学习状态筛选">
            {(
              [
                { id: 'all', label: '全部状态' },
                { id: 'unread', label: `未学 (${stats.unreadUnits})` },
                { id: 'reading', label: `学习中 (${stats.readingUnits})` },
                { id: 'done', label: `已掌握 (${stats.doneUnits})` },
                { id: 'starred', label: '重点星标' },
              ] as Array<{ id: ProgressFilter; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`segmented-item ${statusFilter === opt.id ? 'active' : ''}`}
                onClick={() => setStatusFilter(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={handleToggleAllDomains}
            title={allFilteredExpanded ? '收起其余领域，仅保留当前单元所在领域' : '展开全部领域目录'}
          >
            <Icon name={allFilteredExpanded ? 'chevron-down' : 'chevron-right'} size={14} />
            <span>{allFilteredExpanded ? '仅展当前' : '全部展开'}</span>
          </button>
        </div>
      </header>

      {/* Main Split: Left 2-Level Knowledge Tree + Right Unit Workspace */}
      <div className="master-split">
        {/* Level 2 + Level 3: Hierarchical Domain -> Unit Navigation Tree */}
        <aside className="master-tree-pane" aria-label="知识领域与单元层级导航">
          <div className="list-pane-header">
            <span>
              共 {filteredDomains.length} 个领域 · {visibleUnits.length} 个单元
            </span>
            <span>点击圆点快速标进度</span>
          </div>

          <div className="master-tree-scroll">
            {battlefieldSections.length === 0 ? (
              <div className="empty-state" style={{ padding: '42px 20px' }}>
                <div className="empty-icon-box">
                  <Icon name="layers" size={20} />
                </div>
                <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: 4 }}>
                  没有匹配的八股母题单元
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 12 }}>
                  尝试切换筛选状态或清空搜索关键词
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setSearch('');
                    setStatusFilter('all');
                    setBattlefield('all');
                  }}
                >
                  重置全部筛选
                </button>
              </div>
            ) : (
              battlefieldSections.map((sec) => {
                const bfStats = stats.byBattlefield[sec.battlefield];
                return (
                  <section key={sec.battlefield} className="master-tree-section">
                    <div className="master-part-divider">
                      <span className={`master-part-dot ${sec.meta.accentClass}`} />
                      <span className="master-part-title">{sec.meta.partLabel}</span>
                      <span className="master-part-ratio">
                        {bfStats.done}/{bfStats.total}
                      </span>
                    </div>

                    <div className="master-domain-stack">
                      {sec.groups.map(({ domain, units }) => {
                        const isExpanded = isFiltering || Boolean(expandedDomainIds[domain.id]);
                        const domainDone = domain.units.filter(
                          (u) => getUnitProgress(progressMap, u.id).status === 'done'
                        ).length;
                        const domainPct =
                          domain.units.length > 0
                            ? Math.round((domainDone / domain.units.length) * 100)
                            : 0;
                        const liveCount = liveDomainStats.get(domain.id)?.questionCount || 0;
                        const displayFreq = liveCount > 0 ? liveCount : domain.baselineCount;
                        const hasActiveChild = units.some((u) => u.id === activeUnit.id);

                        return (
                          <div
                            key={domain.id}
                            className={`master-domain-node ${hasActiveChild ? 'has-active' : ''}`}
                          >
                            <button
                              type="button"
                              className="master-domain-header"
                              aria-expanded={isExpanded}
                              onClick={() =>
                                setExpandedDomainIds((prev) => ({
                                  ...prev,
                                  [domain.id]: !isExpanded,
                                }))
                              }
                            >
                              <div className="master-domain-top">
                                <span className="master-domain-chevron">
                                  <Icon
                                    name={isExpanded ? 'chevron-down' : 'chevron-right'}
                                    size={14}
                                  />
                                </span>
                                <span className="master-domain-index">
                                  {String(domain.index).padStart(2, '0')}
                                </span>
                                <span className="master-domain-title">{domain.title}</span>
                                <span className="master-domain-badges">
                                  <span className="master-domain-freq" title="近 90 天面经真实题量">
                                    {displayFreq}题
                                  </span>
                                  <span
                                    className={`master-domain-count ${domainDone === domain.units.length ? 'complete' : ''}`}
                                  >
                                    {domainDone}/{domain.units.length}
                                  </span>
                                </span>
                              </div>
                              <div className="master-domain-bar">
                                <div
                                  className={`master-domain-bar-fill ${domainPct >= 100 ? 'done' : ''}`}
                                  style={{ width: `${domainPct}%` }}
                                />
                              </div>
                            </button>

                            {isExpanded && (
                              <div className="master-unit-branch">
                                {units.map((unit) => {
                                  const prog = getUnitProgress(progressMap, unit.id);
                                  const isSelected = unit.id === activeUnit.id;
                                  const checkedCnt = unit.questions.filter((q) =>
                                    prog.checkedQuestionIds.includes(q.id)
                                  ).length;

                                  return (
                                    <div
                                      key={unit.id}
                                      ref={isSelected ? activeUnitRowRef : undefined}
                                      className={`master-unit-row ${isSelected ? 'active' : ''} status-${prog.status}`}
                                      title={`${unit.code} ${unit.title}`}
                                      onClick={() => setSelectedUnitId(unit.id)}
                                      role="button"
                                      tabIndex={0}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                          e.preventDefault();
                                          setSelectedUnitId(unit.id);
                                        }
                                      }}
                                    >
                                      <button
                                        type="button"
                                        className={`master-status-dot-btn status-${prog.status}`}
                                        title={`当前：${STATUS_LABEL[prog.status]}（点击切换为${STATUS_LABEL[getNextStatus(prog.status)]}）`}
                                        aria-label={`切换 ${unit.title} 学习状态`}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          onUpdateProgress(unit.id, {
                                            status: getNextStatus(prog.status),
                                          });
                                        }}
                                      >
                                        {prog.status === 'done' ? (
                                          <Icon name="check" size={11} />
                                        ) : prog.status === 'reading' ? (
                                          <span className="master-dot-inner" />
                                        ) : null}
                                      </button>

                                      <span className="master-unit-code">{unit.code}</span>
                                      <span className="master-unit-title">{unit.title}</span>

                                      <span className="master-unit-meta">
                                        {prog.starred && (
                                          <span className="master-unit-star" title="重点复习">
                                            <Icon name="star" size={12} />
                                          </span>
                                        )}
                                        <span className="master-unit-ratio">
                                          {checkedCnt}/{unit.questions.length}
                                        </span>
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })
            )}
          </div>
        </aside>

        {/* Level 4: Active Unit Deep Study & Self-Test Pane */}
        <section className="reader-pane master-detail-pane" aria-label="母题单元学习详情">
          {/* Sticky Topbar: Breadcrumb + Status Control + Prev/Next */}
          <div className="reader-topbar master-detail-topbar">
            <nav className="master-breadcrumb" aria-label="知识层级路径">
              <span className={`master-crumb-bf ${activeBfMeta.accentClass}`}>
                {activeBfMeta.shortLabel}
              </span>
              <Icon name="chevron-right" size={13} className="master-crumb-sep" />
              <span className="master-crumb-domain">
                领域 {activeDomain.index} · {activeDomain.title}
              </span>
              <Icon name="chevron-right" size={13} className="master-crumb-sep" />
              <span className="master-crumb-unit">单元 {activeUnit.code}</span>
            </nav>

            <div className="master-topbar-actions">
              <div className="segmented master-status-seg" role="group" aria-label="单元学习状态">
                {(['unread', 'reading', 'done'] as StudyStatus[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    className={`segmented-item master-st-btn ${activeProgress.status === st ? `active st-${st}` : ''}`}
                    onClick={() => onUpdateProgress(activeUnit.id, { status: st })}
                  >
                    {STATUS_LABEL[st]}
                  </button>
                ))}
              </div>

              <button
                type="button"
                className={`btn btn-sm ${activeProgress.starred ? 'master-star-active' : ''}`}
                onClick={() =>
                  onUpdateProgress(activeUnit.id, { starred: !activeProgress.starred })
                }
                title={activeProgress.starred ? '取消重点复习标记' : '标记为重点复习单元'}
              >
                <Icon name="star" size={14} />
                <span>{activeProgress.starred ? '已标重点' : '标重点'}</span>
              </button>

              <div className="master-nav-arrows">
                <button
                  type="button"
                  className="btn btn-icon"
                  disabled={!prevUnit}
                  title={prevUnit ? `上一单元：${prevUnit.code} ${prevUnit.title}` : '已是第一个单元'}
                  onClick={() => prevUnit && setSelectedUnitId(prevUnit.id)}
                >
                  <Icon name="arrow-left" size={14} />
                </button>
                <button
                  type="button"
                  className="btn btn-icon"
                  disabled={!nextUnit}
                  title={nextUnit ? `下一单元：${nextUnit.code} ${nextUnit.title}` : '已是最后一个单元'}
                  onClick={() => nextUnit && setSelectedUnitId(nextUnit.id)}
                >
                  <Icon name="arrow-right" size={14} />
                </button>
              </div>
            </div>
          </div>

          {/* Scrollable Detail Content */}
          <div className="reader-scroll" ref={readerScrollRef}>
            <div className="master-detail-inner">
              {/* Unit Title & Meta Badges */}
              <div className="master-unit-header">
                <div className="master-badge-row">
                  <span className={`pill ${activeBfMeta.pillClass}`}>{activeBfMeta.label}</span>
                  <span
                    className={`pill ${activeUnit.priority === 'P0' ? 'pill-danger' : 'pill-warning'}`}
                  >
                    {activeUnit.priority} {activeUnit.priority === 'P0' ? '必杀' : '高频'}
                  </span>
                  <span className="pill pill-neutral">{activeUnit.heatLabel}</span>
                  {activeUnit.companies.map((co) => (
                    <span key={co} className="pill pill-neutral master-co-pill">
                      {co}
                    </span>
                  ))}
                </div>
                <h1 className="master-h1">
                  <span className="master-h1-code">{activeUnit.code}</span>
                  <span>{activeUnit.title}</span>
                </h1>
                <p className="master-domain-sub">{activeDomain.subtitle}</p>
              </div>

              {/* Hero Callout: 核心母题 */}
              <div className={`master-question-hero ${activeBfMeta.accentClass}`}>
                <div className="master-hero-top">
                  <span className="master-hero-eyebrow">
                    <Icon name="target" size={14} />
                    <span>核心母题 · 讲透这一题就能覆盖本单元全部追问</span>
                  </span>
                  <button
                    type="button"
                    className={`btn btn-sm ${recallMode ? 'btn-primary' : ''}`}
                    onClick={() => {
                      setRecallMode((prev) => !prev);
                      setRevealedSteps({});
                    }}
                  >
                    <Icon name={recallMode ? 'eye' : 'eye-off'} size={14} />
                    <span>{recallMode ? '退出自测（显示骨架）' : '背诵自测（遮住骨架）'}</span>
                  </button>
                </div>
                <div className="master-question-text">{activeUnit.masterQuestion}</div>
              </div>

              {/* Section 1: 破题因果骨架 */}
              <section className="master-section-block">
                <div className="master-section-head">
                  <div className="master-section-title">
                    <Icon name="compass" size={15} />
                    <h2>破题因果骨架</h2>
                    <span className="pill pill-neutral">
                      {activeUnit.backbone.length} 步因果链
                    </span>
                  </div>
                  {recallMode && (
                    <div className="master-recall-hint">
                      <span>
                        自测中 · 已揭示 {revealedStepCount}/{activeUnit.backbone.length} 步（点击单步揭示提示）
                      </span>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => {
                          const all: Record<number, boolean> = {};
                          activeUnit.backbone.forEach((_, i) => {
                            all[i] = true;
                          });
                          setRevealedSteps(all);
                        }}
                      >
                        全部揭示
                      </button>
                    </div>
                  )}
                </div>

                <div className="master-backbone-list">
                  {activeUnit.backbone.map((step, idx) => {
                    const isHidden = recallMode && !revealedSteps[idx];
                    return (
                      <div
                        key={step.title}
                        className={`master-backbone-step ${isHidden ? 'is-masked' : ''}`}
                        onClick={
                          isHidden
                            ? () => setRevealedSteps((prev) => ({ ...prev, [idx]: true }))
                            : undefined
                        }
                        role={isHidden ? 'button' : undefined}
                        tabIndex={isHidden ? 0 : undefined}
                        onKeyDown={
                          isHidden
                            ? (e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  setRevealedSteps((prev) => ({ ...prev, [idx]: true }));
                                }
                              }
                            : undefined
                        }
                      >
                        <div className="master-step-num">
                          {String(idx + 1).padStart(2, '0')}
                        </div>
                        <div className="master-step-body">
                          <div className="master-step-title">{step.title}</div>
                          <div className={`master-step-detail ${isHidden ? 'blurred' : ''}`}>
                            {step.detail}
                          </div>
                          {isHidden && (
                            <span className="master-step-reveal-chip">
                              <Icon name="eye" size={12} />
                              <span>点击揭示第 {idx + 1} 步要点</span>
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* Section 2: 高频真题自测清单 */}
              <section className="master-section-block">
                <div className="master-section-head">
                  <div className="master-section-title">
                    <Icon name="check-circle" size={15} />
                    <h2>高频真题自测清单</h2>
                    <span
                      className={`pill ${unitPct >= 100 ? 'pill-success' : unitPct > 0 ? 'pill-warning' : 'pill-neutral'}`}
                    >
                      {checkedInUnit} / {activeUnit.questions.length} · {unitPct}%
                    </span>
                  </div>
                  <div className="row-wrap" style={{ gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={checkedInUnit >= activeUnit.questions.length}
                      onClick={handleCheckAllQuestions}
                    >
                      <Icon name="check" size={13} />
                      <span>全部已掌握</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={checkedInUnit === 0 && activeProgress.status === 'unread'}
                      onClick={handleResetUnit}
                    >
                      <Icon name="rotate-ccw" size={13} />
                      <span>重置本单元</span>
                    </button>
                  </div>
                </div>

                <div className="master-unit-progress-bar">
                  <div
                    className={`master-unit-progress-fill ${unitPct >= 100 ? 'done' : ''}`}
                    style={{ width: `${unitPct}%` }}
                  />
                </div>

                <div className="checklist-group" style={{ marginTop: 10 }}>
                  {activeUnit.questions.map((q, idx) => {
                    const checked = activeCheckedSet.has(q.id);
                    return (
                      <button
                        key={q.id}
                        type="button"
                        className={`checklist-item master-q-item ${checked ? 'checked' : ''}`}
                        onClick={() => handleToggleQuestion(q.id)}
                      >
                        <span className="checklist-box">
                          {checked && <Icon name="check" size={12} />}
                        </span>
                        <span className="checklist-num">
                          {String(idx + 1).padStart(2, '0')}.
                        </span>
                        <span className="checklist-text">{q.text}</span>
                        <span className="master-q-companies">
                          {q.companies.map((c) => (
                            <span key={c} className="master-q-co-tag">
                              {c}
                            </span>
                          ))}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Section 3: 个人复盘笔记 */}
              <section className="master-section-block">
                <div className="master-section-head">
                  <div className="master-section-title">
                    <Icon name="file-text" size={15} />
                    <h2>个人复盘笔记 / 易错点</h2>
                  </div>
                  <span className="master-save-hint">
                    {noteSaveState === 'saving'
                      ? '正在保存…'
                      : noteSaveState === 'saved'
                        ? '已自动保存至本地 SQLite'
                        : '失焦或停顿后自动保存到本地'}
                  </span>
                </div>
                <textarea
                  className="textarea master-note-area"
                  placeholder="记录你在模拟面试中卡壳的点、和自己项目结合的切入话术、或者需要补齐的源码细节…"
                  value={noteDraft}
                  onChange={(e) => handleNoteChange(e.target.value)}
                  onBlur={handleNoteBlur}
                />
              </section>

              {/* Section 4: 库内关联真实面经 */}
              <section className="master-section-block">
                <div className="master-section-head">
                  <div className="master-section-title">
                    <Icon name="book" size={15} />
                    <h2>库内关联真实面经</h2>
                    <span className="pill pill-neutral">
                      匹配 {activeLinkedRecords.length} 篇
                    </span>
                  </div>
                  <div className="row-wrap" style={{ gap: 8 }}>
                    <span className="master-save-hint">点击直接跳转至对应面经全文</span>
                    {activeLinkedRecords.length > 8 && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setShowAllLinked((prev) => !prev)}
                      >
                        <Icon
                          name={showAllLinked ? 'chevron-down' : 'chevron-right'}
                          size={13}
                        />
                        <span>
                          {showAllLinked
                            ? '收起至前 8 篇'
                            : `展开全部 ${activeLinkedRecords.length} 篇`}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {activeLinkedRecords.length === 0 ? (
                  <div className="master-linked-empty">
                    本地面经库中暂未匹配到该领域的历史面经，可通过「采集与收录」补充采集。
                  </div>
                ) : (
                  <>
                    <div className="master-linked-grid">
                      {(showAllLinked
                        ? activeLinkedRecords
                        : activeLinkedRecords.slice(0, 8)
                      ).map(({ record, hitCount }) => (
                        <button
                          key={record.id}
                          type="button"
                          className="master-linked-card"
                          onClick={() => onJumpToInterview(record.id)}
                        >
                          <div className="master-linked-top">
                            <span className="master-linked-company">{record.company}</span>
                            <span className="master-linked-hits">{hitCount} 题相关</span>
                          </div>
                          <div className="master-linked-title">{record.title}</div>
                          <div className="master-linked-foot">
                            <span>
                              {record.publishDate} · {record.category}
                            </span>
                            <span
                              className={`master-linked-status st-${record.studyStatus}`}
                            >
                              {STATUS_LABEL[record.studyStatus]}
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>

                    {activeLinkedRecords.length > 8 && (
                      <button
                        type="button"
                        className="master-linked-more-btn"
                        onClick={() => setShowAllLinked((prev) => !prev)}
                      >
                        <Icon
                          name={showAllLinked ? 'chevron-down' : 'chevron-right'}
                          size={14}
                        />
                        <span>
                          {showAllLinked
                            ? `收起关联面经列表（仅显示最相关前 8 篇）`
                            : `展开剩余 ${activeLinkedRecords.length - 8} 篇关联面经（共 ${activeLinkedRecords.length} 篇）`}
                        </span>
                      </button>
                    )}
                  </>
                )}
              </section>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
