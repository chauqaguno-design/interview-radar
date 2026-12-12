import fs from 'node:fs';
import path from 'node:path';
import {
  app,
  BrowserWindow,
  Menu,
  nativeImage,
  Notification,
  shell,
  Tray,
} from 'electron';
import type { AppSettings } from '../shared/types';
import { LocalDatabase } from './storage/database';
import { CrawlPipeline } from './connectors/pipeline';
import { DailyScheduler } from './scheduler/dailyScheduler';
import { registerIpcHandlers } from './ipc';

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let db: LocalDatabase | null = null;
let pipeline: CrawlPipeline | null = null;
let scheduler: DailyScheduler | null = null;
let isQuitting = false;

function resolveAssetPath(fileName: string): string {
  const candidates = [
    path.resolve(__dirname, '../assets', fileName),
    path.resolve(process.cwd(), 'assets', fileName),
    path.resolve(app.getAppPath(), 'assets', fileName),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return candidates[0];
}

function applyAutoLaunch(settings: AppSettings): void {
  if (!app.isPackaged) return;
  try {
    app.setLoginItemSettings({
      openAtLogin: settings.autoLaunch,
      openAsHidden: settings.minimizeToTray,
    });
  } catch (err) {
    console.warn('[main] setLoginItemSettings failed:', err);
  }
}

function showMainWindow(): void {
  if (!mainWindow) {
    createMainWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function createMainWindow(): BrowserWindow {
  const iconPath = resolveAssetPath('icon.png');
  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1040,
    minHeight: 680,
    title: '面经雷达',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    backgroundColor: '#f6f7f9',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.resolve(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    void win.loadURL(devUrl);
  } else {
    void win.loadFile(path.resolve(__dirname, '../dist/index.html'));
  }

  win.on('close', (event) => {
    const minimizeToTray = db?.getSettings().minimizeToTray ?? true;
    if (!isQuitting && minimizeToTray) {
      event.preventDefault();
      win.hide();
    }
  });

  win.on('closed', () => {
    mainWindow = null;
  });

  mainWindow = win;
  return win;
}

function setupTray(): void {
  const iconPath = resolveAssetPath('icon.png');
  const img = fs.existsSync(iconPath)
    ? nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 })
    : nativeImage.createEmpty();

  tray = new Tray(img);
  tray.setToolTip('面经雷达 · Java后端 & Agent 面经库');

  const menu = Menu.buildFromTemplate([
    {
      label: '打开面经雷达',
      click: () => showMainWindow(),
    },
    {
      label: '立即同步今日面经',
      click: () => {
        showMainWindow();
        if (pipeline && !pipeline.isRunning()) {
          void pipeline.runDailySync('manual');
        }
      },
    },
    {
      label: '打开本地面经库文件夹',
      click: () => {
        if (!db) return;
        const dir = db.getSettings().outputDir;
        fs.mkdirSync(dir, { recursive: true });
        void shell.openPath(dir);
      },
    },
    { type: 'separator' },
    {
      label: '退出面经雷达',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(menu);
  tray.on('click', () => showMainWindow());
}

const gotSingleLock = app.requestSingleInstanceLock();
if (!gotSingleLock) {
  app.quit();
} else {
  app.commandLine.appendSwitch('disable-blink-features', 'AutomationControlled');

  app.on('second-instance', () => {
    showMainWindow();
  });

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);

    const defaultOutputDir = path.join(app.getPath('documents'), '面经雷达知识库');
    fs.mkdirSync(defaultOutputDir, { recursive: true });

    const dbPath = path.join(app.getPath('userData'), 'mianjing-radar.db');
    db = new LocalDatabase(dbPath, defaultOutputDir);
    await db.init();

    const initialSettings = db.getSettings();
    fs.mkdirSync(initialSettings.outputDir, { recursive: true });
    applyAutoLaunch(initialSettings);

    pipeline = new CrawlPipeline(db, {
      onProgress: (event) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('collector:progress', event);
        }
      },
      onNotify: (title, body) => {
        if (Notification.isSupported()) {
          const n = new Notification({ title, body });
          n.on('click', () => showMainWindow());
          n.show();
        }
      },
    });

    registerIpcHandlers({
      db,
      pipeline,
      getMainWindow: () => mainWindow,
      onSettingsUpdated: (nextSettings) => {
        applyAutoLaunch(nextSettings);
      },
    });

    scheduler = new DailyScheduler(
      () => db!.getSettings(),
      () => db!.getLastDailyRunDate(),
      () => pipeline!.isRunning(),
      async () => {
        await pipeline!.runDailySync('scheduled');
      }
    );
    scheduler.start();

    createMainWindow();
    setupTray();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    // Keep app running in system tray until user explicitly clicks Exit
  });

  app.on('before-quit', () => {
    isQuitting = true;
    scheduler?.stop();
    db?.close();
  });
}
