import React, { useState } from 'react';
import type { PlatformAuthStatus } from '../../shared/types';
import { Icon } from '../components/Icon';

interface AccountsViewProps {
  statuses: PlatformAuthStatus[];
  onRefreshStatuses: () => Promise<void>;
  onOpenLogin: (platform: 'nowcoder' | 'xiaohongshu') => Promise<void>;
  onClearSession: (platform: 'nowcoder' | 'xiaohongshu') => Promise<void>;
}

const PLATFORM_META: Record<
  'nowcoder' | 'xiaohongshu',
  {
    name: string;
    subtitle: string;
    tips: string;
  }
> = {
  nowcoder: {
    name: '牛客网 (NowCoder)',
    subtitle: '以纯文本技术面经为主，数据结构清晰，Java 后端与校招帖子覆盖率高',
    tips: '登录后可完整查看需要登录态的长贴全文；每日低频同步 1 次即可保持稳定。',
  },
  xiaohongshu: {
    name: '小红书 (Xiaohongshu)',
    subtitle: 'AI Agent 应用开发、Java+AI 工程岗位与大厂最新暑期/秋招面经更新极快，常含长图笔记',
    tips: '小红书搜索与笔记详情强依赖登录态，建议使用个人小号扫码登录；如遇安全验证，请再次点击“打开内置窗口”手动确认。',
  },
};

export const AccountsView: React.FC<AccountsViewProps> = ({
  statuses,
  onRefreshStatuses,
  onOpenLogin,
  onClearSession,
}) => {
  const [busyPlatform, setBusyPlatform] = useState<string | null>(null);

  const handleLogin = async (platform: 'nowcoder' | 'xiaohongshu') => {
    setBusyPlatform(platform);
    try {
      await onOpenLogin(platform);
    } finally {
      setBusyPlatform(null);
    }
  };

  const handleClear = async (platform: 'nowcoder' | 'xiaohongshu') => {
    setBusyPlatform(platform);
    try {
      await onClearSession(platform);
    } finally {
      setBusyPlatform(null);
    }
  };

  return (
    <div className="page-scroll">
      <div className="page-container">
        <div className="page-header">
          <div>
            <h1 className="page-title">平台连接（免手动抓 Cookie）</h1>
            <p className="page-desc">
              使用软件内置隔离浏览器扫码登录，登录会话仅保存在你本机磁盘中，绝不上传第三方服务器。
            </p>
          </div>
          <button type="button" className="btn" onClick={() => void onRefreshStatuses()}>
            <Icon name="refresh" size={14} />
            <span>刷新状态</span>
          </button>
        </div>

        <div className="callout">
          <Icon name="shield" size={16} />
          <div>
            <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: 2 }}>
              个人低频安全策略
            </div>
            <div>
              软件默认<strong>每天仅自动拉取 1 次</strong>，并在抓取详情之间加入了随机等待间隔。如果小红书或牛客弹出人机验证/滑块，软件会立即暂停该平台采集并提醒你，请点击对应平台的「打开内置窗口」手动完成验证即可，不会强行绕过平台风控。
            </div>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 16 }}>
          {(['nowcoder', 'xiaohongshu'] as const).map((platform) => {
            const st = statuses.find((s) => s.platform === platform);
            const meta = PLATFORM_META[platform];
            const loggedIn = Boolean(st?.loggedIn);
            const isBusy = busyPlatform === platform;

            return (
              <div key={platform} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="row-between">
                  <div>
                    <h2 className="card-title">{meta.name}</h2>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{meta.subtitle}</div>
                  </div>
                  <span className={`pill ${loggedIn ? 'pill-success' : 'pill-warning'}`}>
                    <span className={`status-dot ${loggedIn ? 'online' : 'offline'}`} />
                    {loggedIn ? '已连接' : '未登录'}
                  </span>
                </div>

                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 8,
                    background: 'var(--surface-alt)',
                    border: '1px solid var(--border)',
                    fontSize: 12.5,
                    color: 'var(--text-secondary)',
                  }}
                >
                  {st?.detail || '正在检测本地会话状态…'}
                </div>

                <div style={{ fontSize: 12, color: 'var(--text-muted)', flex: 1 }}>{meta.tips}</div>

                <div className="row-wrap" style={{ paddingTop: 4 }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={isBusy}
                    onClick={() => void handleLogin(platform)}
                  >
                    <Icon name="external" size={14} />
                    <span>
                      {isBusy
                        ? '等待窗口关闭…'
                        : loggedIn
                          ? '打开内置窗口（验证/切换）'
                          : '打开内置窗口扫码登录'}
                    </span>
                  </button>

                  {loggedIn && (
                    <button
                      type="button"
                      className="btn btn-ghost"
                      disabled={isBusy}
                      onClick={() => void handleClear(platform)}
                    >
                      退出并清除会话
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
