import React, { useEffect, useState } from 'react';
import type {
  AgyCliStatus,
  AgyEffort,
  AgyModelOption,
  AiEngineMode,
  AppSettings,
  DirectoryLayout,
  KeywordSubscription,
  ProjectPolicy,
  RecruitmentCategory,
  TrackDirection,
} from '../../shared/types';
import { MODEL_PRESETS } from '../../shared/defaults';
import { Icon } from '../components/Icon';

interface SettingsViewProps {
  settings: AppSettings;
  onSaveSettings: (next: AppSettings) => Promise<void>;
  onTestModel: (
    kind: 'text' | 'vision',
    draft: AppSettings
  ) => Promise<{ ok: boolean; message: string }>;
  onTestAgyCli: (draft: AppSettings) => Promise<{ ok: boolean; message: string }>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onSaveSettings,
  onTestModel,
  onTestAgyCli,
}) => {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [showTextKey, setShowTextKey] = useState(false);
  const [showVisionKey, setShowVisionKey] = useState(false);
  const [testingText, setTestingText] = useState(false);
  const [testingVision, setTestingVision] = useState(false);
  const [testingAgy, setTestingAgy] = useState(false);
  const [agyStatus, setAgyStatus] = useState<AgyCliStatus | null>(null);
  const [agyModels, setAgyModels] = useState<AgyModelOption[]>([]);
  const [loadingAgyMeta, setLoadingAgyMeta] = useState(false);
  const [newKw, setNewKw] = useState('');
  const [newTrack, setNewTrack] = useState<TrackDirection>('Java后端');
  const [newCat, setNewCat] = useState<RecruitmentCategory | ''>('');

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const refreshAgyInfo = async (customPath?: string) => {
    setLoadingAgyMeta(true);
    try {
      const status = await window.mianjingAPI.detectAgyCli(customPath);
      setAgyStatus(status);
      if (status.installed) {
        const models = await window.mianjingAPI.listAgyModels(customPath);
        setAgyModels(models);
      } else {
        setAgyModels([]);
      }
    } finally {
      setLoadingAgyMeta(false);
    }
  };

  useEffect(() => {
    void refreshAgyInfo(settings.agyCli.executablePath);
  }, [settings.agyCli.executablePath]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveSettings(draft);
    } finally {
      setSaving(false);
    }
  };

  const applyTextPreset = (presetId: string) => {
    const preset = MODEL_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setDraft((prev) => ({
      ...prev,
      textModel: {
        ...prev.textModel,
        providerPreset: preset.id,
        baseUrl: preset.baseUrl,
        model: preset.defaultTextModel,
      },
      visionModel:
        preset.defaultVisionModel && prev.visionModel.reuseTextConfig
          ? { ...prev.visionModel, model: preset.defaultVisionModel }
          : prev.visionModel,
    }));
  };

  const applyVisionPreset = (presetId: string) => {
    const preset = MODEL_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setDraft((prev) => ({
      ...prev,
      visionModel: {
        ...prev.visionModel,
        providerPreset: preset.id,
        baseUrl: preset.baseUrl,
        model: preset.defaultVisionModel || preset.defaultTextModel,
      },
    }));
  };

  const addSubscription = () => {
    const kw = newKw.trim();
    if (!kw) return;
    const item: KeywordSubscription = {
      id: `sub-${Date.now()}`,
      keyword: kw,
      trackHint: newTrack,
      categoryHint: newCat || undefined,
      platforms: ['nowcoder', 'xiaohongshu'],
      enabled: true,
    };
    setDraft((prev) => ({
      ...prev,
      subscriptions: [...prev.subscriptions, item],
    }));
    setNewKw('');
  };

  const toggleSubPlatform = (id: string, platform: 'nowcoder' | 'xiaohongshu') => {
    setDraft((prev) => ({
      ...prev,
      subscriptions: prev.subscriptions.map((sub) => {
        if (sub.id !== id) return sub;
        const has = sub.platforms.includes(platform);
        const nextPlatforms = has
          ? sub.platforms.filter((p) => p !== platform)
          : [...sub.platforms, platform];
        return {
          ...sub,
          platforms: nextPlatforms.length ? nextPlatforms : [platform],
        };
      }),
    }));
  };

  const selectedTextPreset = MODEL_PRESETS.find((p) => p.id === draft.textModel.providerPreset);

  return (
    <div className="page-scroll">
      <div className="page-container">
        <div className="page-header">
          <div>
            <h1 className="page-title">偏好设置</h1>
            <p className="page-desc">
              管理 Java 后端 + Agent 订阅词、本地 Markdown 目录与去噪规则、每日定时和 OpenAI 兼容模型。
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            disabled={saving}
            onClick={() => void handleSave()}
          >
            <Icon name="check-circle" size={15} />
            <span>{saving ? '保存中…' : '保存设置'}</span>
          </button>
        </div>

        {/* 1. Local Markdown & Project Isolation */}
        <div className="card">
          <h2 className="card-title">
            <Icon name="folder" size={15} />
            <span>本地 Markdown 知识库与去噪策略</span>
          </h2>
          <p className="card-sub">
            每篇面经生成独立 .md 文件（仅问题清单，不生成答案）。修改策略保存后会自动同步更新现有本地文件。
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="form-field">
              <label className="form-label">面经保存根目录</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="text"
                  className="input"
                  value={draft.outputDir}
                  onChange={(e) => setDraft({ ...draft, outputDir: e.target.value })}
                />
                <button
                  type="button"
                  className="btn"
                  onClick={async () => {
                    const picked = await window.mianjingAPI.chooseOutputDir();
                    if (picked) setDraft((prev) => ({ ...prev, outputDir: picked }));
                  }}
                >
                  选择文件夹
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => void window.mianjingAPI.revealInFolder(draft.outputDir)}
                >
                  打开
                </button>
              </div>
            </div>

            <div className="form-grid">
              <div className="form-field">
                <label className="form-label">原作者个人项目题处理方式</label>
                <select
                  className="select"
                  value={draft.projectPolicy}
                  onChange={(e) =>
                    setDraft({ ...draft, projectPolicy: e.target.value as ProjectPolicy })
                  }
                >
                  <option value="fold">文末折叠隔离（推荐，不干扰八股复习，需要时可展开）</option>
                  <option value="strip">彻底剔除（不写入本地 Markdown 文件）</option>
                </select>
              </div>

              <div className="form-field">
                <label className="form-label">目录层级规范</label>
                <select
                  className="select"
                  value={draft.directoryLayout}
                  onChange={(e) =>
                    setDraft({ ...draft, directoryLayout: e.target.value as DirectoryLayout })
                  }
                >
                  <option value="three-level">三级目录：实习或秋招 / Java后端或Agent开发 / 公司</option>
                  <option value="flat">二级扁平：实习或秋招 / 公司（靠文件名区分方向）</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* 2. Daily Schedule & Desktop App */}
        <div className="card">
          <h2 className="card-title">
            <Icon name="clock" size={15} />
            <span>每日一爬定时与桌面快捷行为</span>
          </h2>
          <p className="card-sub">默认每天仅自动运行 1 次，兼顾新鲜度与小红书/牛客账号安全。</p>

          <div className="switch-row">
            <div>
              <div style={{ fontWeight: 600 }}>开启每日自动同步</div>
              <div className="form-hint">每天在指定时间自动抓取并整理最新面经</div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <input
                type="time"
                className="input"
                style={{ width: 112, padding: '5px 8px' }}
                value={draft.dailyScheduleTime}
                disabled={!draft.dailyScheduleEnabled}
                onChange={(e) => setDraft({ ...draft, dailyScheduleTime: e.target.value })}
              />
              <button
                type="button"
                className="switch"
                data-checked={draft.dailyScheduleEnabled}
                aria-label="开关每日自动同步"
                onClick={() =>
                  setDraft({ ...draft, dailyScheduleEnabled: !draft.dailyScheduleEnabled })
                }
              />
            </div>
          </div>

          <div className="switch-row">
            <div>
              <div style={{ fontWeight: 600 }}>开机错过时自动补跑一次</div>
              <div className="form-hint">如果昨天或今天到点时电脑关机，下次打开软件时自动补同步一次</div>
            </div>
            <button
              type="button"
              className="switch"
              data-checked={draft.catchUpOnStartup}
              aria-label="开关开机补跑"
              onClick={() => setDraft({ ...draft, catchUpOnStartup: !draft.catchUpOnStartup })}
            />
          </div>

          <div className="switch-row">
            <div>
              <div style={{ fontWeight: 600 }}>关闭窗口时最小化到系统托盘</div>
              <div className="form-hint">让每日定时同步在后台静默常驻，点托盘图标可随时唤起</div>
            </div>
            <button
              type="button"
              className="switch"
              data-checked={draft.minimizeToTray}
              aria-label="开关最小化到托盘"
              onClick={() => setDraft({ ...draft, minimizeToTray: !draft.minimizeToTray })}
            />
          </div>

          <div className="switch-row">
            <div>
              <div style={{ fontWeight: 600 }}>Windows 开机自动启动</div>
              <div className="form-hint">仅在安装版生效，开机后静默驻留托盘</div>
            </div>
            <button
              type="button"
              className="switch"
              data-checked={draft.autoLaunch}
              aria-label="开关开机自启"
              onClick={() => setDraft({ ...draft, autoLaunch: !draft.autoLaunch })}
            />
          </div>

          <div className="switch-row">
            <div>
              <div style={{ fontWeight: 600 }}>单关键词每次最多扫描条数</div>
              <div className="form-hint">建议 5–10 条，每天只拉最新帖子，减少无效消耗与平台风控</div>
            </div>
            <input
              type="number"
              className="input"
              min={2}
              max={20}
              style={{ width: 84, textAlign: 'center' }}
              value={draft.maxPostsPerKeyword}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  maxPostsPerKeyword: Math.min(20, Math.max(2, Number(e.target.value) || 8)),
                })
              }
            />
          </div>
        </div>

        {/* 3. Subscriptions */}
        <div className="card">
          <div className="row-between" style={{ marginBottom: 12 }}>
            <div>
              <h2 className="card-title">
                <Icon name="search" size={15} />
                <span>订阅关键词（Java后端 + Agent应用开发岗）</span>
              </h2>
              <p className="card-sub" style={{ marginBottom: 0 }}>
                开启需要监控的平台与关键词；AI 清洗会自动过滤纯大模型算法岗（预训练/SFT/RLHF 推导类）面经。
              </p>
            </div>
            <div className="row-wrap">
              <button
                type="button"
                className={`btn btn-sm ${draft.nowcoderEnabled ? 'btn-primary' : ''}`}
                onClick={() => setDraft({ ...draft, nowcoderEnabled: !draft.nowcoderEnabled })}
              >
                牛客：{draft.nowcoderEnabled ? '已启用' : '已停用'}
              </button>
              <button
                type="button"
                className={`btn btn-sm ${draft.xiaohongshuEnabled ? 'btn-primary' : ''}`}
                onClick={() =>
                  setDraft({ ...draft, xiaohongshuEnabled: !draft.xiaohongshuEnabled })
                }
              >
                小红书：{draft.xiaohongshuEnabled ? '已启用' : '已停用'}
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
            {draft.subscriptions.map((sub) => (
              <div
                key={sub.id}
                className="row-between"
                style={{
                  padding: '9px 12px',
                  borderRadius: 9,
                  background: 'var(--surface-alt)',
                  border: '1px solid var(--border)',
                }}
              >
                <div className="row-wrap">
                  <button
                    type="button"
                    className="switch"
                    data-checked={sub.enabled}
                    aria-label={`启用 ${sub.keyword}`}
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        subscriptions: prev.subscriptions.map((s) =>
                          s.id === sub.id ? { ...s, enabled: !s.enabled } : s
                        ),
                      }))
                    }
                  />
                  <span style={{ fontWeight: 600 }}>{sub.keyword}</span>
                  <span className={`pill ${sub.trackHint === 'Agent开发' ? 'pill-agent' : 'pill-java'}`}>
                    {sub.trackHint}
                  </span>
                  {sub.categoryHint && (
                    <span
                      className={`pill ${
                        sub.categoryHint === '实习' ? 'pill-intern' : 'pill-autumn'
                      }`}
                    >
                      {sub.categoryHint}
                    </span>
                  )}
                </div>

                <div className="row-wrap">
                  <button
                    type="button"
                    className={`btn btn-sm ${
                      sub.platforms.includes('nowcoder') ? 'btn-primary' : ''
                    }`}
                    onClick={() => toggleSubPlatform(sub.id, 'nowcoder')}
                  >
                    牛客
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${
                      sub.platforms.includes('xiaohongshu') ? 'btn-primary' : ''
                    }`}
                    onClick={() => toggleSubPlatform(sub.id, 'xiaohongshu')}
                  >
                    小红书
                  </button>
                  <button
                    type="button"
                    className="btn btn-icon btn-ghost"
                    title="删除关键词"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        subscriptions: prev.subscriptions.filter((s) => s.id !== sub.id),
                      }))
                    }
                  >
                    <Icon name="trash" size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <input
              type="text"
              className="input"
              placeholder="新增监控关键词，例如：美团 Java 秋招 面经 / 腾讯 Agent 应用开发 实习 面经"
              value={newKw}
              onChange={(e) => setNewKw(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addSubscription();
                }
              }}
            />
            <select
              className="select"
              style={{ width: 120 }}
              value={newTrack}
              onChange={(e) => setNewTrack(e.target.value as TrackDirection)}
            >
              <option value="Java后端">Java后端</option>
              <option value="Agent开发">Agent开发</option>
              <option value="待分类">通用</option>
            </select>
            <select
              className="select"
              style={{ width: 105 }}
              value={newCat}
              onChange={(e) => setNewCat(e.target.value as RecruitmentCategory | '')}
            >
              <option value="">不限类别</option>
              <option value="实习">实习</option>
              <option value="秋招">秋招</option>
            </select>
            <button type="button" className="btn" onClick={addSubscription}>
              <Icon name="plus" size={14} />
              <span>添加</span>
            </button>
          </div>
        </div>

        {/* 4. AI Engine: Local Antigravity CLI or OpenAI-compatible API */}
        <div className="card">
          <div className="row-between" style={{ marginBottom: 12 }}>
            <div>
              <h2 className="card-title">
                <Icon name="sparkles" size={15} />
                <span>AI 清洗与识图引擎</span>
              </h2>
              <p className="card-sub" style={{ marginBottom: 0 }}>
                用于过滤水贴、剥离原作者私人项目题并按 Java / Agent 域拆分纯问题清单（绝不生成答案）。
              </p>
            </div>

            <div className="segmented" role="group" aria-label="AI 引擎模式">
              {(
                [
                  { id: 'agy-cli', label: '本机 Antigravity CLI（免 Key）' },
                  { id: 'openai-api', label: 'OpenAI 兼容 API' },
                ] as Array<{ id: AiEngineMode; label: string }>
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`segmented-item ${draft.aiEngine === item.id ? 'active' : ''}`}
                  onClick={() => setDraft({ ...draft, aiEngine: item.id })}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {draft.aiEngine === 'agy-cli' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div
                className={`callout ${
                  agyStatus?.installed
                    ? 'callout-success'
                    : loadingAgyMeta
                      ? ''
                      : 'callout-warning'
                }`}
              >
                <Icon
                  name={
                    agyStatus?.installed
                      ? 'check-circle'
                      : loadingAgyMeta
                        ? 'refresh'
                        : 'alert'
                  }
                  size={16}
                  className={!agyStatus?.installed && loadingAgyMeta ? 'spin' : undefined}
                />
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                    {agyStatus?.installed
                      ? `已检测到本机 Antigravity CLI（${agyStatus.version}）`
                      : loadingAgyMeta
                        ? '正在检测本机 Antigravity CLI…'
                        : '未检测到本机 Antigravity CLI'}
                  </div>
                  <div>
                    {agyStatus?.detail ||
                      '直接复用你电脑上已登录的 agy 命令行，无需填写任何第三方 API Key，且原生支持小红书截图识图。'}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={loadingAgyMeta}
                  onClick={() => void refreshAgyInfo(draft.agyCli.executablePath)}
                >
                  <Icon name="refresh" size={13} className={loadingAgyMeta ? 'spin' : undefined} />
                  <span>重新检测</span>
                </button>
              </div>

              <div className="form-grid">
                <div className="form-field">
                  <label className="form-label">使用模型（来自本机 agy models）</label>
                  <select
                    className="select"
                    value={draft.agyCli.model}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        agyCli: { ...draft.agyCli, model: e.target.value },
                      })
                    }
                  >
                    <option value="">跟随 Antigravity CLI 默认模型</option>
                    {agyModels.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label} ({m.id})
                      </option>
                    ))}
                    {draft.agyCli.model &&
                      !agyModels.some((m) => m.id === draft.agyCli.model) && (
                        <option value={draft.agyCli.model}>{draft.agyCli.model}</option>
                      )}
                  </select>
                  <div className="form-hint">
                    推荐选轻量高速档（如 gemini-4-hydrogen-low），整理每篇面经仅需约 6–10 秒
                  </div>
                </div>

                <div className="form-field">
                  <label className="form-label">思考强度（--effort）</label>
                  <select
                    className="select"
                    value={draft.agyCli.effort}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        agyCli: { ...draft.agyCli, effort: e.target.value as AgyEffort },
                      })
                    }
                  >
                    <option value="low">low（最快、省额度，推荐日常面经整理）</option>
                    <option value="medium">medium（均衡）</option>
                    <option value="high">high（复杂长帖深度拆分）</option>
                  </select>
                </div>
              </div>

              <div className="form-field">
                <label className="form-label">agy 可执行文件路径（留空则自动查找）</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    type="text"
                    className="input"
                    placeholder={
                      agyStatus?.executablePath ||
                      '自动探测（如 C:\\Users\\你的用户名\\AppData\\Local\\agy\\bin\\agy.exe）'
                    }
                    value={draft.agyCli.executablePath}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        agyCli: { ...draft.agyCli, executablePath: e.target.value },
                      })
                    }
                  />
                  <button
                    type="button"
                    className="btn"
                    disabled={testingAgy}
                    onClick={async () => {
                      setTestingAgy(true);
                      try {
                        await onTestAgyCli(draft);
                      } finally {
                        setTestingAgy(false);
                      }
                    }}
                  >
                    {testingAgy ? '测试中…' : '测试 CLI 连接'}
                  </button>
                </div>
              </div>

              <div className="switch-row" style={{ paddingTop: 4 }}>
                <div>
                  <div style={{ fontWeight: 600 }}>通过 Antigravity CLI 自动识别小红书截图/长图</div>
                  <div className="form-hint">
                    遇到小红书图片笔记时，将图片暂存后交给 agy 直接读图提取题目，免配置独立视觉 API
                  </div>
                </div>
                <button
                  type="button"
                  className="switch"
                  data-checked={draft.agyCli.enableVision}
                  aria-label="开关 Antigravity CLI 识图"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      agyCli: { ...draft.agyCli, enableVision: !draft.agyCli.enableVision },
                    })
                  }
                />
              </div>
            </div>
          ) : (
            <>
              <div className="row-wrap" style={{ marginBottom: 12 }}>
                {MODEL_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className={`btn btn-sm ${
                      draft.textModel.providerPreset === preset.id ? 'btn-primary' : ''
                    }`}
                    onClick={() => applyTextPreset(preset.id)}
                  >
                    {preset.name}
                  </button>
                ))}
              </div>

              {selectedTextPreset && (
                <div className="form-hint" style={{ marginBottom: 12 }}>
                  {selectedTextPreset.note}
                </div>
              )}

              <div className="form-grid" style={{ marginBottom: 12 }}>
                <div className="form-field">
                  <label className="form-label">文本整理 Base URL</label>
                  <input
                    type="text"
                    className="input"
                    value={draft.textModel.baseUrl}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        textModel: { ...draft.textModel, baseUrl: e.target.value },
                      })
                    }
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">文本模型名称</label>
                  <input
                    type="text"
                    className="input"
                    value={draft.textModel.model}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        textModel: { ...draft.textModel, model: e.target.value },
                      })
                    }
                  />
                </div>
              </div>

              <div className="form-field" style={{ marginBottom: 16 }}>
                <label className="form-label">API Key</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    type={showTextKey ? 'text' : 'password'}
                    className="input"
                    placeholder="sk-..."
                    value={draft.textModel.apiKey}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        textModel: { ...draft.textModel, apiKey: e.target.value },
                      })
                    }
                  />
                  <button
                    type="button"
                    className="btn btn-icon"
                    onClick={() => setShowTextKey((v) => !v)}
                    aria-label="显示或隐藏密钥"
                  >
                    <Icon name={showTextKey ? 'eye-off' : 'eye'} size={14} />
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={testingText}
                    onClick={async () => {
                      setTestingText(true);
                      try {
                        await onTestModel('text', draft);
                      } finally {
                        setTestingText(false);
                      }
                    }}
                  >
                    {testingText ? '测试中…' : '测试连接'}
                  </button>
                </div>
              </div>

              <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '16px 0' }} />

              <div className="switch-row" style={{ paddingTop: 0 }}>
                <div>
                  <div style={{ fontWeight: 600 }}>开启小红书长图识图（多模态视觉模型）</div>
                  <div className="form-hint">小红书大量面经是备忘录长截图，开启后自动把图片文字转成文本再拆分八股</div>
                </div>
                <button
                  type="button"
                  className="switch"
                  data-checked={draft.visionModel.enabled}
                  aria-label="开关视觉识图"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      visionModel: { ...draft.visionModel, enabled: !draft.visionModel.enabled },
                    })
                  }
                />
              </div>

              {draft.visionModel.enabled && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 12 }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13 }}>
                    <input
                      type="checkbox"
                      checked={draft.visionModel.reuseTextConfig}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          visionModel: {
                            ...draft.visionModel,
                            reuseTextConfig: e.target.checked,
                          },
                        })
                      }
                    />
                    <span>与上方文本模型共用 Base URL 与 API Key（适合通义百炼 / Gemini / 豆包等）</span>
                  </label>

                  {!draft.visionModel.reuseTextConfig && (
                    <>
                      <div className="row-wrap">
                        {MODEL_PRESETS.filter((p) => p.defaultVisionModel || p.id === 'custom').map(
                          (preset) => (
                            <button
                              key={preset.id}
                              type="button"
                              className={`btn btn-sm ${
                                draft.visionModel.providerPreset === preset.id ? 'btn-primary' : ''
                              }`}
                              onClick={() => applyVisionPreset(preset.id)}
                            >
                              {preset.name}
                            </button>
                          )
                        )}
                      </div>
                      <div className="form-grid">
                        <div className="form-field">
                          <label className="form-label">视觉模型 Base URL</label>
                          <input
                            type="text"
                            className="input"
                            value={draft.visionModel.baseUrl}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                visionModel: { ...draft.visionModel, baseUrl: e.target.value },
                              })
                            }
                          />
                        </div>
                        <div className="form-field">
                          <label className="form-label">视觉模型 API Key</label>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <input
                              type={showVisionKey ? 'text' : 'password'}
                              className="input"
                              placeholder="sk-..."
                              value={draft.visionModel.apiKey}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  visionModel: { ...draft.visionModel, apiKey: e.target.value },
                                })
                              }
                            />
                            <button
                              type="button"
                              className="btn btn-icon"
                              onClick={() => setShowVisionKey((v) => !v)}
                            >
                              <Icon name={showVisionKey ? 'eye-off' : 'eye'} size={14} />
                            </button>
                          </div>
                        </div>
                      </div>
                    </>
                  )}

                  <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
                    <div className="form-field" style={{ flex: 1 }}>
                      <label className="form-label">视觉模型名称（如 qwen-vl-max / gemini-2.5-flash）</label>
                      <input
                        type="text"
                        className="input"
                        value={draft.visionModel.model}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            visionModel: { ...draft.visionModel, model: e.target.value },
                          })
                        }
                      />
                    </div>
                    <button
                      type="button"
                      className="btn"
                      disabled={testingVision}
                      onClick={async () => {
                        setTestingVision(true);
                        try {
                          await onTestModel('vision', draft);
                        } finally {
                          setTestingVision(false);
                        }
                      }}
                    >
                      {testingVision ? '测试中…' : '测试视觉接口'}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', paddingBottom: 8 }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={saving}
            onClick={() => void handleSave()}
          >
            <Icon name="check-circle" size={15} />
            <span>{saving ? '保存中…' : '保存全部设置'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
