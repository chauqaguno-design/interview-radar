import React from 'react';
import type { PlatformAuthStatus, ThemeMode } from '../../shared/types';
import { Icon, type IconName } from './Icon';

export type NavTab = 'library' | 'master' | 'collector' | 'accounts' | 'settings';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  totalCount: number;
  masterProgressText?: string;
  isSyncing: boolean;
  authStatuses: PlatformAuthStatus[];
  nextRunText: string;
  theme: ThemeMode;
  onChangeTheme: (theme: ThemeMode) => void;
  onOpenLibraryFolder: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  totalCount,
  masterProgressText,
  isSyncing,
  authStatuses,
  nextRunText,
  theme,
  onChangeTheme,
  onOpenLibraryFolder,
}) => {
  const connectedCount = authStatuses.filter((a) => a.loggedIn).length;

  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: IconName;
    badge?: string;
    spin?: boolean;
  }> = [
    { id: 'library', label: '面经知识库', icon: 'book', badge: String(totalCount) },
    { id: 'master', label: '八股母题', icon: 'layers', badge: masterProgressText },
    {
      id: 'collector',
      label: '采集与收录',
      icon: isSyncing ? 'refresh' : 'download',
      badge: isSyncing ? '同步中' : undefined,
      spin: isSyncing,
    },
    {
      id: 'accounts',
      label: '平台连接',
      icon: 'link',
      badge: `${connectedCount}/2`,
    },
    { id: 'settings', label: '偏好设置', icon: 'settings' },
  ];

  return (
    <aside className="sidebar">
      <div>
        <div className="brand-lockup">
          <div className="brand-mark">
            <Icon name="radar" size={17} />
          </div>
          <div>
            <div className="brand-title">面经雷达</div>
            <div className="brand-sub">Java后端 · Agent开发</div>
          </div>
        </div>

        <nav className="nav-list" aria-label="主导航">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`nav-item ${activeTab === item.id ? 'active' : ''}`}
              onClick={() => onSelectTab(item.id)}
            >
              <span className="nav-item-left">
                <Icon name={item.icon} size={15} className={item.spin ? 'spin' : undefined} />
                <span>{item.label}</span>
              </span>
              {item.badge && <span className="nav-badge">{item.badge}</span>}
            </button>
          ))}
        </nav>
      </div>

      <div className="sidebar-footer">
        <div className="schedule-pill">
          <div className="schedule-pill-row">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Icon name="clock" size={13} />
              <span>每日自动同步</span>
            </span>
          </div>
          <div style={{ color: 'var(--text-muted)' }}>下次：{nextRunText}</div>
        </div>

        <button
          type="button"
          className="btn btn-sm"
          style={{ width: '100%' }}
          onClick={onOpenLibraryFolder}
        >
          <Icon name="folder" size={14} />
          <span>打开本地面经文件夹</span>
        </button>

        <div className="theme-switcher" role="group" aria-label="主题切换">
          {(
            [
              { id: 'light', label: '浅色', icon: 'sun' },
              { id: 'warm', label: '护眼', icon: 'coffee' },
              { id: 'dark', label: '深色', icon: 'moon' },
            ] as Array<{ id: ThemeMode; label: string; icon: IconName }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              className={`theme-btn ${theme === t.id ? 'active' : ''}`}
              onClick={() => onChangeTheme(t.id)}
            >
              <Icon name={t.icon} size={13} />
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </div>
    </aside>
  );
};
