import { BrowserWindow, session } from 'electron';
import type { PlatformAuthStatus } from '../../shared/types';

export type AuthPlatform = 'nowcoder' | 'xiaohongshu';

export class PlatformAuthError extends Error {
  constructor(
    public readonly platform: AuthPlatform,
    public readonly code: 'needs_auth' | 'captcha_required',
    message: string,
    public readonly verificationUrl?: string
  ) {
    super(message);
    this.name = 'PlatformAuthError';
  }
}

const lastVerificationUrls: Partial<Record<AuthPlatform, string>> = {};

export function setLastVerificationUrl(platform: AuthPlatform, url: string | undefined): void {
  if (url && /^https?:\/\//i.test(url)) {
    lastVerificationUrls[platform] = url;
  }
}

export function getLastVerificationUrl(platform: AuthPlatform): string | undefined {
  return lastVerificationUrls[platform];
}

export function clearLastVerificationUrl(platform: AuthPlatform): void {
  delete lastVerificationUrls[platform];
}

export function getPartitionName(platform: AuthPlatform): string {
  return `persist:${platform}`;
}

export function getCleanUserAgent(): string {
  const chromeVer = process.versions.chrome || '134.0.0.0';
  return `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVer} Safari/537.36`;
}

export function configurePlatformSession(platform: AuthPlatform): Electron.Session {
  const ses = session.fromPartition(getPartitionName(platform));
  ses.setUserAgent(getCleanUserAgent());
  return ses;
}

export async function getPlatformAuthStatus(platform: AuthPlatform): Promise<PlatformAuthStatus> {
  const ses = configurePlatformSession(platform);
  const checkedAt = new Date().toISOString();

  if (platform === 'nowcoder') {
    const cookies = await ses.cookies.get({ domain: 'nowcoder.com' });
    const names = new Set(cookies.map((c) => c.name));
    const loggedIn =
      names.has('t') ||
      names.has('NOWCODER_UID') ||
      names.has('NOWCODER_USER') ||
      cookies.some((c) => c.name.toLowerCase().includes('token') && c.value.length > 8);

    return {
      platform,
      loggedIn,
      checkedAt,
      detail: loggedIn
        ? '已检测到牛客有效登录态，可正常同步最新面经与全文'
        : '未登录（牛客部分帖子游客可读，登录后续抓取更完整）',
    };
  }

  const cookies = await ses.cookies.get({ domain: 'xiaohongshu.com' });
  const hasWebSession = cookies.some((c) => c.name === 'web_session' && c.value.length > 8);
  const hasA1 = cookies.some((c) => c.name === 'a1' && c.value.length > 6);
  const loggedIn = hasWebSession && hasA1;

  return {
    platform,
    loggedIn,
    checkedAt,
    detail: loggedIn
      ? '已检测到小红书登录会话（web_session 有效）'
      : '未登录小红书，请点击上方按钮扫码登录（建议使用小号，每天低频拉取一次）',
    needsAction: !loggedIn,
  };
}

export async function openPlatformLoginWindow(
  platform: AuthPlatform,
  parent?: BrowserWindow | null
): Promise<PlatformAuthStatus> {
  configurePlatformSession(platform);
  const pendingVerifyUrl = lastVerificationUrls[platform];
  const targetUrl =
    pendingVerifyUrl ||
    (platform === 'nowcoder'
      ? 'https://www.nowcoder.com/login'
      : 'https://www.xiaohongshu.com/explore');
  const title =
    platform === 'nowcoder'
      ? '登录牛客网 — 登录后直接关闭此窗口即可保存登录态'
      : pendingVerifyUrl
        ? '小红书安全验证 — 请完成页面验证（若无需验证可浏览一条笔记）后关闭此窗口'
        : '登录小红书 — 扫码登录（或完成安全验证）后关闭此窗口即可';

  const win = new BrowserWindow({
    width: 1120,
    height: 760,
    parent: parent || undefined,
    title,
    autoHideMenuBar: true,
    webPreferences: {
      partition: getPartitionName(platform),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.webContents.setUserAgent(getCleanUserAgent());
  await win.loadURL(targetUrl).catch(() => {});

  await new Promise<void>((resolve) => {
    win.once('closed', () => resolve());
  });

  clearLastVerificationUrl(platform);
  return getPlatformAuthStatus(platform);
}

export async function clearPlatformSession(platform: AuthPlatform): Promise<PlatformAuthStatus> {
  const ses = configurePlatformSession(platform);
  await ses.clearStorageData();
  await ses.clearCache();
  return getPlatformAuthStatus(platform);
}

export function createWorkerWindow(platform: AuthPlatform): BrowserWindow {
  configurePlatformSession(platform);
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    show: false,
    webPreferences: {
      partition: getPartitionName(platform),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  win.webContents.setUserAgent(getCleanUserAgent());
  return win;
}

export async function loadUrlWithTimeout(
  win: BrowserWindow,
  url: string,
  timeoutMs = 25_000,
  retries = 1,
  httpReferrer?: string
): Promise<void> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const loadPromise = httpReferrer
        ? win.loadURL(url, { httpReferrer })
        : win.loadURL(url);
      await Promise.race([
        loadPromise,
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error(`页面加载超时 (${timeoutMs / 1000}s): ${url}`)), timeoutMs)
        ),
      ]);
      return;
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (attempt < retries && /ERR_FAILED|ERR_CONNECTION|ERR_TIMED_OUT|ERR_ABORTED/i.test(msg)) {
        await sleep(2200);
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

export async function fetchImageAsDataUrl(params: {
  platform: AuthPlatform;
  imageUrl: string;
  referer: string;
  maxBytes?: number;
}): Promise<string | null> {
  const maxBytes = params.maxBytes ?? 5 * 1024 * 1024;
  let normalized = params.imageUrl.startsWith('//')
    ? `https:${params.imageUrl}`
    : params.imageUrl.trim();
  // Electron ses.fetch blocks plain http:// on xhscdn.com with ERR_BLOCKED_BY_CLIENT; upgrade to https://
  if (/^http:\/\//i.test(normalized)) {
    normalized = normalized.replace(/^http:\/\//i, 'https://');
  }
  if (!/^https?:\/\//i.test(normalized)) return null;

  const ses = configurePlatformSession(params.platform);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const resp = await ses.fetch(normalized, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        Referer: params.referer,
        'User-Agent': getCleanUserAgent(),
        Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
      },
    });
    if (!resp.ok) return null;
    const contentType = (resp.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
    if (!contentType.startsWith('image/')) return null;
    const arrayBuf = await resp.arrayBuffer();
    if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > maxBytes) return null;
    const base64 = Buffer.from(arrayBuf).toString('base64');
    return `data:${contentType};base64,${base64}`;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function randomJitter(minMs = 1800, maxMs = 3600): Promise<void> {
  const ms = Math.floor(minMs + Math.random() * (maxMs - minMs));
  return sleep(ms);
}
