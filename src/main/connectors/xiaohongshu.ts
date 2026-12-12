import crypto from 'node:crypto';
import type { BrowserWindow } from 'electron';
import type { RawPostInput } from '../../shared/types';
import {
  formatLocalYmd,
  isDateInRange,
  parseFlexibleDate,
} from '../../shared/dateRange';
import {
  createWorkerWindow,
  fetchImageAsDataUrl,
  getPlatformAuthStatus,
  loadUrlWithTimeout,
  PlatformAuthError,
  randomJitter,
  setLastVerificationUrl,
  sleep,
} from './sessionManager';

export interface XhsSearchCandidate {
  platform: 'xiaohongshu';
  postId: string;
  noteId: string;
  title: string;
  url: string;
  xsecToken?: string;
  publishDate?: string;
  author?: string;
  hasToken?: boolean;
  scrollTop?: number;
}

export interface XhsSearchOptions {
  limit?: number;
  startDate?: string;
  endDate?: string;
  maxScrolls?: number;
}

export interface XhsFeedNoteCard {
  note_id?: string;
  title?: string;
  desc?: string;
  time?: number;
  last_update_time?: number;
  user?: { nickname?: string };
  tag_list?: Array<{ name?: string }>;
  image_list?: Array<{
    url_default?: string;
    url_pre?: string;
    info_list?: Array<{ url?: string }>;
  }>;
}

export interface XhsApiErrorInfo {
  status: number;
  code?: number;
  msg?: string;
  url: string;
}

const XHS_SPAM_TITLE =
  /卖课|训练营|辅导班|私信领取|资料领取|加微信|有偿|保过|内推码|求捞|许愿oc|接好运|还愿|offer选择|offer对比|薪资对比|含完整答案|建议收藏|高频考点|高频题总结|高频面试题|高频问题大汇总|面经总结|\d+\s*(?:道|题).*(?:总结|合集|汇总|整理|全解|精选)|面试必备|面试现状|求职的现状|备战\d+年|求简历指导|转码大失败|华为od|运维工程师|测试开发|测开|客户端开发|游戏客户端|数据开发|离线数仓|嵌入式|网安|信安|产品经理|pe产品工程师|算法岗/i;
const XHS_PURE_FRONTEND = /(?:前端开发|前端实习|web前端|前端一面|前端二面)/i;
const XHS_TARGET_DEV = /(?:ai全栈|ai\s*全栈|agent|大模型应用|后端|服务端|java)/i;
const XHS_INTERVIEW_SIGNAL =
  /面经|凉经|一面|二面|三面|终面|hr面|技术面|实习|秋招|面试|八股|手撕|拷打|java|agent|后端|全栈|大模型应用|rag|mcp/i;
const XHS_IMAGE_POINTER_RE =
  /看图|见图|图里|图中|图片|滑动|整理在图|详见图|具体看图|放图|贴图|如图|在图里|见配图/i;

export function extractXhsUrl(input: string): string | null {
  const match = input.match(
    /https?:\/\/(?:www\.)?(?:xiaohongshu\.com|xhslink\.com)\/[^\s"'<>）)]+/i
  );
  return match ? match[0].replace(/[.,;!?，。；！？]+$/, '') : null;
}

export function extractXhsNoteId(url: string): string | null {
  const m = url.match(/\/(?:explore|discovery\/item|search_result)\/([a-f0-9]{16,32})/i);
  return m ? m[1] : null;
}

export function extractXhsPostId(url: string): string {
  const noteId = extractXhsNoteId(url);
  if (noteId) return `xhs_${noteId}`;
  return `xhs_${crypto.createHash('md5').update(url.split('?')[0]).digest('hex').slice(0, 12)}`;
}

export function normalizeXhsExploreUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const noteId = extractXhsNoteId(rawUrl);
    if (!noteId || !parsed.hostname.includes('xiaohongshu.com')) return rawUrl;
    const token = parsed.searchParams.get('xsec_token') || '';
    const source = parsed.searchParams.get('xsec_source') || (token ? 'pc_search' : '');
    if (token) {
      return `https://www.xiaohongshu.com/explore/${noteId}?xsec_token=${encodeURIComponent(token)}&xsec_source=${encodeURIComponent(source)}`;
    }
    return `https://www.xiaohongshu.com/explore/${noteId}`;
  } catch {
    return rawUrl;
  }
}

export function normalizeXhsDateHint(raw: unknown): string | null {
  if (typeof raw === 'number') return parseFlexibleDate(raw);
  if (typeof raw !== 'string') return null;
  // Strip XHS prefix/location like "编辑于 2026-12-08 浙江" or "昨天 14:20 广东"
  const cleaned = raw
    .replace(/^(?:编辑于|发布于)\s*/g, '')
    .replace(/\s+[\u4e00-\u9fa5]{2,8}$/, '')
    .trim();
  return parseFlexibleDate(cleaned) || parseFlexibleDate(raw);
}

export function extractHashtagsFromText(text: string): string[] {
  const tags: string[] = [];
  const regex = /#([^#\s\n]{1,32})#/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(text)) !== null) {
    const t = m[1].replace(/\[话题\]$/g, '').trim();
    if (t && !tags.includes(t)) tags.push(t);
  }
  return tags;
}

/**
 * Decides which native Xiaohongshu time-window filter chip to click in the filter popover.
 * Keeping XHS's default "综合" sort within a tight native time window surfaces real first-hand
 * interviews while avoiding the 80%+ SEO/marketing spam that floods XHS "最新" sort.
 */
export function pickXhsTimeFilter(
  startDate?: string,
  endDate?: string,
  now: Date = new Date()
): '一天内' | '一周内' | '半年内' | null {
  if (!startDate) {
    // Daily sync: use 一周内 + local seen_posts dedupe so we catch recent ranked interviews cleanly
    return '一周内';
  }
  const startMs = new Date(`${startDate}T00:00:00`).getTime();
  if (!Number.isFinite(startMs)) return '一周内';

  const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59).getTime();
  const daysBack = Math.ceil((todayEnd - startMs) / 86_400_000);
  if (daysBack <= 1 && (!endDate || endDate >= formatLocalYmd(now))) {
    return '一天内';
  }
  if (daysBack <= 8) return '一周内';
  if (daysBack <= 185) return '半年内';
  return null;
}

/**
 * Smart OCR gating:
 * On Xiaohongshu every post has at least 1 cover image. If a note already has a substantial text
 * description (>= 280 chars) and only 1 decorative cover image (without pointing to images), skip
 * image OCR so it rides the fast 5-post Stage B batch text extractor (~3.4s/post vs ~18s/post).
 */
export function shouldDownloadXhsImages(desc: string, imageCount: number): boolean {
  if (imageCount <= 0) return false;
  const trimmed = desc.trim();
  if (trimmed.length < 280) return true;
  if (XHS_IMAGE_POINTER_RE.test(trimmed)) return true;
  if (imageCount >= 2 && trimmed.length < 750) return true;
  return false;
}

function isRiskApiCode(code?: number, status?: number): boolean {
  if (status === 461 || status === 471) return true;
  return code === 461 || code === 471 || code === 300011 || code === 300012;
}

function extractImageUrlsFromFeedCard(noteCard: XhsFeedNoteCard): string[] {
  const urls: string[] = [];
  for (const img of noteCard.image_list || []) {
    const raw = img.url_default || img.url_pre || img.info_list?.[0]?.url || '';
    const u = raw.replace(/^http:\/\//i, 'https://').trim();
    if (u && !urls.includes(u)) urls.push(u);
  }
  return urls.slice(0, 6);
}

/**
 * Open-source style Xiaohongshu SPA + CDP session crawler (inspired by MediaCrawler / xiaohongshu-mcp).
 * Instead of cold-reloading `/explore/<id>` full pages (which re-triggers `redcaptcha` on every note),
 * this opens a single warm search page, applies native 「图文 + 综合 + 时间范围」 filters, runs caller's
 * batch triage BEFORE clicking any cards, and clicks ONLY surviving cards IN-PAGE while capturing the
 * official `POST /api/sns/web/v1/feed` JSON response directly via Electron CDP.
 */
export class XhsSpaSession {
  private win: BrowserWindow | null = null;
  private cdpAttached = false;
  private pendingReqs = new Map<string, { url: string; status: number }>();
  private searchMetaById = new Map<
    string,
    {
      id: string;
      xsecToken: string;
      title: string;
      type: string;
      publishHint: string;
      author: string;
    }
  >();
  private feedById = new Map<string, XhsFeedNoteCard>();
  private lastFeedError: XhsApiErrorInfo | null = null;
  private lastSearchError: XhsApiErrorInfo | null = null;

  private async ensureWindowReady(): Promise<BrowserWindow> {
    if (this.win && !this.win.isDestroyed() && this.cdpAttached) {
      return this.win;
    }

    if (this.win && !this.win.isDestroyed()) {
      this.destroy();
    }

    const win = createWorkerWindow('xiaohongshu');
    this.win = win;
    // IMPORTANT (Electron 35): load about:blank BEFORE attaching CDP + Network.enable so Network.enable never hangs
    await loadUrlWithTimeout(win, 'about:blank', 10_000, 0);

    try {
      win.webContents.debugger.attach('1.3');
      await Promise.race([
        win.webContents.debugger.sendCommand('Network.enable'),
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error('CDP Network.enable timeout')), 8000)),
      ]);
      this.cdpAttached = true;

      win.webContents.debugger.on('message', async (_ev, method, params) => {
        if (method === 'Network.responseReceived') {
          const u = String(params?.response?.url || '');
          const status = Number(params?.response?.status || 0);
          if (
            u.includes('/api/sns/web/v1/search/notes') ||
            u.includes('/api/sns/web/v1/feed')
          ) {
            this.pendingReqs.set(String(params.requestId), { url: u, status });
          }
        } else if (method === 'Network.loadingFinished') {
          const reqId = String(params?.requestId || '');
          const info = this.pendingReqs.get(reqId);
          if (!info) return;
          this.pendingReqs.delete(reqId);
          if (!this.win || this.win.isDestroyed() || !this.cdpAttached) return;

          try {
            const bodyRes = await this.win.webContents.debugger.sendCommand('Network.getResponseBody', {
              requestId: reqId,
            });
            const text = bodyRes.base64Encoded
              ? Buffer.from(bodyRes.body, 'base64').toString('utf8')
              : String(bodyRes.body || '');
            const json = JSON.parse(text) as {
              code?: number;
              success?: boolean;
              msg?: string;
              data?: {
                items?: Array<{
                  id?: string;
                  model_type?: string;
                  xsec_token?: string;
                  note_card?: XhsFeedNoteCard & {
                    display_title?: string;
                    type?: string;
                    corner_tag_info?: Array<{ type?: string; text?: string }>;
                  };
                }>;
              };
            };

            if (info.url.includes('/api/sns/web/v1/search/notes')) {
              if (json.success === false || isRiskApiCode(json.code, info.status)) {
                this.lastSearchError = {
                  status: info.status,
                  code: json.code,
                  msg: json.msg,
                  url: info.url,
                };
              }
              const items = json?.data?.items || [];
              for (const it of items) {
                if (it.model_type !== 'note' || !it.id || !it.note_card) continue;
                const nc = it.note_card;
                const publishTag =
                  (nc.corner_tag_info || []).find((t) => t?.type === 'publish_time')?.text || '';
                this.searchMetaById.set(it.id, {
                  id: it.id,
                  xsecToken: it.xsec_token || '',
                  title: String(nc.display_title || nc.title || '').trim(),
                  type: String(nc.type || 'normal'),
                  publishHint: publishTag,
                  author: String(nc.user?.nickname || '').trim(),
                });
              }
            } else if (info.url.includes('/api/sns/web/v1/feed')) {
              if (json.success === false || isRiskApiCode(json.code, info.status)) {
                this.lastFeedError = {
                  status: info.status,
                  code: json.code,
                  msg: json.msg,
                  url: info.url,
                };
              }
              const nc = json?.data?.items?.[0]?.note_card;
              if (nc?.note_id) {
                this.feedById.set(nc.note_id, nc);
              }
            }
          } catch {
            // Preflight OPTIONS or aborted responses have no body — harmless
          }
        }
      });
    } catch {
      this.cdpAttached = false;
    }

    return win;
  }

  private async clickCoordViaCdp(win: BrowserWindow, x: number, y: number): Promise<void> {
    if (this.cdpAttached) {
      await win.webContents.debugger.sendCommand('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x,
        y,
      });
      await win.webContents.debugger.sendCommand('Input.dispatchMouseEvent', {
        type: 'mousePressed',
        x,
        y,
        button: 'left',
        clickCount: 1,
      });
      await win.webContents.debugger.sendCommand('Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        x,
        y,
        button: 'left',
        clickCount: 1,
      });
    } else {
      win.webContents.sendInputEvent({ type: 'mouseMove', x, y });
      win.webContents.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
      win.webContents.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 });
    }
  }

  private async applyNativeSearchFilters(
    win: BrowserWindow,
    timeFilter: '一天内' | '一周内' | '半年内' | null
  ): Promise<void> {
    // 1. Switch channel tab to 图文 (#image) so XHS server filters out video notes natively
    try {
      const clickedImageTab = await win.webContents.executeJavaScript(`
        (() => {
          const el = document.querySelector('#image');
          if (!el) return false;
          if (!el.classList.contains('active')) {
            el.click();
            return true;
          }
          return false;
        })();
      `);
      if (clickedImageTab) {
        await sleep(1600);
      }
    } catch {
      // ignore tab click failure
    }

    // 2. Open .filter popover via real CDP hover and select native time window (keeping 综合 sort!)
    if (!timeFilter || !this.cdpAttached) return;
    try {
      const filterRect = await win.webContents.executeJavaScript(`
        (() => {
          const f = document.querySelector('.filter');
          const r = f?.getBoundingClientRect();
          return r && r.width > 0 ? { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) } : null;
        })();
      `);
      if (!filterRect) return;

      await win.webContents.debugger.sendCommand('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x: filterRect.x,
        y: filterRect.y,
      });
      await sleep(700);

      const targetRect = await win.webContents.executeJavaScript(`
        (() => {
          const target = ${JSON.stringify(timeFilter)};
          const el = Array.from(document.querySelectorAll('span, div, li')).find((node) => {
            const t = (node.textContent || '').trim();
            if (t !== target || node.children.length > 0) return false;
            const r = node.getBoundingClientRect();
            return r.width > 0 && r.height > 0;
          });
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
        })();
      `);

      if (targetRect) {
        await this.clickCoordViaCdp(win, targetRect.x, targetRect.y);
        await sleep(600);
      }

      // Move pointer away to dismiss filter popover cleanly
      await win.webContents.debugger.sendCommand('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x: 50,
        y: 50,
      });
      await sleep(2000);
    } catch {
      // non-fatal; default search results are still usable
    }
  }

  /**
   * Explores one keyword inside the active XHS search page:
   * 1. Loads search page & applies native 「图文 + 综合 + 时间范围」 filter
   * 2. Collects candidate cards (merging CDP `/api/sns/web/v1/search/notes` + DOM)
   * 3. Calls `selectSurvivors(candidates)` so caller can dedupe + run Stage A 15-post batch triage BEFORE any clicks!
   * 4. Clicks ONLY surviving cards IN-PAGE (zero SSR page reloads!) and emits each `RawPostInput` via `onNoteFetched`
   */
  async exploreKeyword(params: {
    keyword: string;
    options?: XhsSearchOptions;
    isCancelled?: () => boolean;
    isAlreadySeen?: (postId: string) => boolean;
    selectSurvivors: (candidates: XhsSearchCandidate[]) => Promise<XhsSearchCandidate[]>;
    onBeforeFetchNote?: (cand: XhsSearchCandidate, idx: number, total: number) => void;
    onNoteFetched: (cand: XhsSearchCandidate, raw: RawPostInput) => Promise<void>;
    onNoteWarning?: (cand: XhsSearchCandidate, message: string) => void;
  }): Promise<{ scannedCount: number; fetchedCount: number }> {
    const auth = await getPlatformAuthStatus('xiaohongshu');
    if (!auth.loggedIn) {
      throw new PlatformAuthError(
        'xiaohongshu',
        'needs_auth',
        '尚未登录小红书，请先前往「平台连接」扫码登录小红书'
      );
    }

    const opts = params.options || {};
    const limit = opts.limit ?? 8;
    const spanDays =
      opts.startDate && opts.endDate
        ? Math.max(
            1,
            Math.ceil(
              (new Date(`${opts.endDate}T23:59:59`).getTime() -
                new Date(`${opts.startDate}T00:00:00`).getTime()) /
                86_400_000
            )
          )
        : 0;
    const defaultMaxScrolls =
      limit >= 12 || spanDays >= 30 ? 6 : opts.startDate ? 3 : 1;
    const maxScrolls = Math.min(8, opts.maxScrolls ?? defaultMaxScrolls);
    const win = await this.ensureWindowReady();

    this.searchMetaById.clear();
    this.lastSearchError = null;
    this.lastFeedError = null;

    const searchUrl = `https://www.xiaohongshu.com/search_result?keyword=${encodeURIComponent(params.keyword)}&source=web_search_result_notes`;
    await loadUrlWithTimeout(win, searchUrl, 28_000, 1, 'https://www.xiaohongshu.com/explore');
    await sleep(3000);

    // Check if search page itself redirected to login/captcha
    const pageCheck = await win.webContents.executeJavaScript(`
      (() => {
        const href = location.href || '';
        const hasCaptchaModal = Boolean(
          document.querySelector('.red-captcha, [class*="captcha-container"], [class*="verify-modal"]')
        );
        if (/\\/website-login\\/captcha|\\/security/i.test(href) || hasCaptchaModal) {
          return { status: 'captcha', href };
        }
        if (document.querySelector('.login-modal, [class*="login-container"]') && !document.querySelector('section.note-item')) {
          return { status: 'needs_auth', href };
        }
        return { status: 'ok', href };
      })();
    `);

    const searchErr = this.lastSearchError as XhsApiErrorInfo | null;
    if (pageCheck?.status === 'captcha' || (searchErr && isRiskApiCode(searchErr.code, searchErr.status))) {
      const verifyUrl = pageCheck?.href || searchUrl;
      setLastVerificationUrl('xiaohongshu', verifyUrl);
      const codeSuffix = searchErr?.code ? `（错误码 ${searchErr.code}）` : '';
      throw new PlatformAuthError(
        'xiaohongshu',
        'captcha_required',
        `小红书搜索页触发安全验证${codeSuffix}，请在「平台连接」点击小红书窗口（会自动打开待验证页面）完成后重试`,
        verifyUrl
      );
    }
    if (pageCheck?.status === 'needs_auth') {
      throw new PlatformAuthError(
        'xiaohongshu',
        'needs_auth',
        '小红书登录状态已失效，请前往「平台连接」重新扫码登录'
      );
    }

    // Apply native 图文 + time-range filter (keeping 综合 sort for high signal)
    const timeFilter = pickXhsTimeFilter(opts.startDate, opts.endDate);
    await this.applyNativeSearchFilters(win, timeFilter);

    type DomCardSnapshot = {
      id: string;
      title: string;
      href: string;
      timeText: string;
      author: string;
      scrollTop: number;
    };
    const domCardMap = new Map<string, DomCardSnapshot>();

    const harvestVisibleCards = async (): Promise<number> => {
      const batch = (await win.webContents.executeJavaScript(`
        (() => {
          const out = [];
          const scrollY = Math.round(window.scrollY || 0);
          const cards = Array.from(document.querySelectorAll('section.note-item'));
          for (const card of cards) {
            if (card.querySelector('.play-icon, [class*="play-icon"], svg[class*="play"]')) continue;
            const links = Array.from(card.querySelectorAll('a[href*="/explore/"], a[href*="/search_result/"]'));
            if (!links.length) continue;
            const tokenized = links.find((a) => a.href.includes('xsec_token='));
            const cover = card.querySelector('a.cover[href]');
            const chosen = tokenized || cover || links[0];
            const m = chosen.href.match(/\\/(?:explore|search_result)\\/([a-f0-9]{16,32})/i);
            if (!m) continue;
            const title = (card.querySelector('.title span, .title, .footer .title')?.textContent || '')
              .trim()
              .replace(/\\s+/g, ' ');
            const timeText = (card.querySelector('.time, [class*="publish"], [class*="date"]')?.textContent || '').trim();
            const author = (card.querySelector('.author .name, .name')?.textContent || '').trim();
            out.push({
              id: m[1],
              title: title.slice(0, 140),
              href: chosen.href,
              timeText,
              author,
              scrollTop: scrollY,
            });
          }
          return out;
        })();
      `)) as DomCardSnapshot[];

      let added = 0;
      for (const item of batch) {
        const prev = domCardMap.get(item.id);
        if (!prev) {
          domCardMap.set(item.id, item);
          added += 1;
        } else if (item.href.includes('xsec_token=') && !prev.href.includes('xsec_token=')) {
          domCardMap.set(item.id, { ...prev, href: item.href });
        }
      }
      return added;
    };

    const countUnseenMatching = (): number => {
      let n = 0;
      for (const card of domCardMap.values()) {
        const apiMeta = this.searchMetaById.get(card.id);
        if (apiMeta?.type === 'video') continue;
        const title = (apiMeta?.title || card.title || '').trim();
        if (
          title &&
          (XHS_SPAM_TITLE.test(title) ||
            (XHS_PURE_FRONTEND.test(title) && !XHS_TARGET_DEV.test(title)))
        ) {
          continue;
        }
        if (title && !XHS_INTERVIEW_SIGNAL.test(title)) continue;
        if (params.isAlreadySeen?.(`xhs_${card.id}`)) continue;
        n += 1;
      }
      return n;
    };

    // Incremental harvest across gentle human-paced scrolls so virtualized cards are never lost
    await harvestVisibleCards();
    const targetUnseenPool = Math.max(limit * 2, 22);
    let staleScrolls = 0;
    for (let s = 0; s < maxScrolls; s++) {
      if (params.isCancelled?.()) break;
      if (countUnseenMatching() >= targetUnseenPool) break;
      await win.webContents.executeJavaScript(`window.scrollBy({ top: 1050, behavior: 'smooth' })`);
      await sleep(1700);
      const newlyFound = await harvestVisibleCards();
      if (newlyFound === 0) {
        staleScrolls += 1;
        if (staleScrolls >= 2) break;
      } else {
        staleScrolls = 0;
      }
    }

    const domCards = Array.from(domCardMap.values());

    const candidates: XhsSearchCandidate[] = [];
    for (const card of domCards) {
      const apiMeta = this.searchMetaById.get(card.id);
      if (apiMeta?.type === 'video') continue;

      const title = (apiMeta?.title || card.title || '').trim();
      if (
        title &&
        (XHS_SPAM_TITLE.test(title) ||
          (XHS_PURE_FRONTEND.test(title) && !XHS_TARGET_DEV.test(title)))
      ) {
        continue;
      }
      if (title && !XHS_INTERVIEW_SIGNAL.test(title)) continue;

      const parsedDate =
        normalizeXhsDateHint(apiMeta?.publishHint) || normalizeXhsDateHint(card.timeText);
      if ((opts.startDate || opts.endDate) && parsedDate) {
        if (!isDateInRange(parsedDate, opts.startDate, opts.endDate)) {
          continue;
        }
      }

      const token = apiMeta?.xsecToken || '';
      const canonicalUrl = token
        ? `https://www.xiaohongshu.com/explore/${card.id}?xsec_token=${encodeURIComponent(token)}&xsec_source=pc_search`
        : normalizeXhsExploreUrl(card.href);

      candidates.push({
        platform: 'xiaohongshu',
        postId: `xhs_${card.id}`,
        noteId: card.id,
        title: title || '小红书面经笔记',
        url: canonicalUrl,
        xsecToken: token || undefined,
        publishDate: parsedDate ?? undefined,
        author: apiMeta?.author || card.author || undefined,
        hasToken: canonicalUrl.includes('xsec_token='),
        scrollTop: card.scrollTop,
      });
    }

    if (candidates.length === 0 || params.isCancelled?.()) {
      return { scannedCount: 0, fetchedCount: 0 };
    }

    // Let pipeline dedupe & run Stage A 15-post fast batch triage BEFORE clicking any cards!
    const survivors = (await params.selectSurvivors(candidates)).slice(0, limit);
    if (survivors.length === 0 || params.isCancelled?.()) {
      return { scannedCount: candidates.length, fetchedCount: 0 };
    }

    let fetchedCount = 0;
    for (let i = 0; i < survivors.length; i++) {
      if (params.isCancelled?.()) break;
      const cand = survivors[i];
      params.onBeforeFetchNote?.(cand, i + 1, survivors.length);

      this.lastFeedError = null;
      this.feedById.delete(cand.noteId);

      // Click the card IN-PAGE to open XHS's native Vue detail modal (ZERO full-page reloads!)
      // If XHS's virtual list unmounted the card after scrolling, scroll back to its recorded scrollTop first.
      const tryClickCard = async (): Promise<boolean> =>
        Boolean(
          await win.webContents.executeJavaScript(`
            (() => {
              const targetId = ${JSON.stringify(cand.noteId)};
              const cards = Array.from(document.querySelectorAll('section.note-item'));
              const card = cards.find((c) => {
                const links = Array.from(c.querySelectorAll('a[href]'));
                return links.some((a) => a.href.includes(targetId));
              });
              if (!card) return false;
              card.scrollIntoView({ behavior: 'instant', block: 'center' });
              const trigger = card.querySelector('a.cover') || card.querySelector('a.title') || card.querySelector('a[href]');
              if (!trigger) return false;
              trigger.click();
              return true;
            })();
          `)
        );

      let clicked = await tryClickCard();
      if (!clicked && typeof cand.scrollTop === 'number') {
        await win.webContents.executeJavaScript(
          `window.scrollTo({ top: ${Math.max(0, Math.round(cand.scrollTop))}, behavior: 'instant' })`
        );
        await sleep(750);
        clicked = await tryClickCard();
      }

      if (!clicked) {
        params.onNoteWarning?.(cand, '卡片已离开当前列表视图，已跳过以防整页重载触发风控');
        continue;
      }

      // Wait up to 4.2s for CDP /api/sns/web/v1/feed JSON OR modal DOM
      for (let w = 0; w < 21; w++) {
        if (this.feedById.has(cand.noteId) || this.lastFeedError) break;
        await sleep(200);
      }
      await sleep(450);

      // Check for genuine security verification redirect or risk API code
      const modalState = await win.webContents.executeJavaScript(`
        (() => {
          const href = location.href || '';
          const hasCaptchaEl = Boolean(
            document.querySelector('.red-captcha, [class*="captcha-container"], [class*="verify-modal"]')
          );
          const isCaptchaUrl = /\\/website-login\\/captcha|\\/security/i.test(href);
          const detailTitle = (document.querySelector('#detail-title, .note-content .title')?.textContent || '').trim();
          const detailDesc = (document.querySelector('#detail-desc, .note-content .desc')?.innerText || '').trim();
          const dateText = (document.querySelector('.bottom-container .date, .note-content .date')?.textContent || '').trim();
          const author = (document.querySelector('.author-wrapper .username, .author .name')?.textContent || '').trim();
          const tags = Array.from(document.querySelectorAll('#detail-desc a.tag, a#hash-tag')).map(
            (a) => (a.textContent || '').replace(/^#+|#+$/g, '').trim()
          ).filter(Boolean);
          const imgs = Array.from(
            document.querySelectorAll('.note-detail-mask img, #noteContainer img, .swiper-slide:not(.swiper-slide-duplicate) img')
          )
            .map((img) => img.getAttribute('src') || '')
            .filter((src) => src && !src.includes('avatar') && src.startsWith('http'));
          return {
            href,
            isCaptcha: isCaptchaUrl || hasCaptchaEl,
            detailTitle,
            detailDesc,
            dateText,
            author,
            tags,
            imgs: Array.from(new Set(imgs)).slice(0, 6),
          };
        })();
      `);

      const feedErr = this.lastFeedError as XhsApiErrorInfo | null;
      if (modalState?.isCaptcha || (feedErr && isRiskApiCode(feedErr.code, feedErr.status))) {
        const verifyUrl =
          modalState?.href && modalState.href.includes('xiaohongshu.com')
            ? modalState.href
            : cand.url;
        setLastVerificationUrl('xiaohongshu', verifyUrl);
        const codeHint = feedErr?.code ? `（错误码 ${feedErr.code}）` : '';
        throw new PlatformAuthError(
          'xiaohongshu',
          'captcha_required',
          `小红书详情接口触发安全验证${codeHint}，请在「平台连接」点击打开小红书窗口（将直达待验证页）完成后重试`,
          verifyUrl
        );
      }

      const apiCard = this.feedById.get(cand.noteId);
      const title =
        String(apiCard?.title || modalState?.detailTitle || cand.title || '').trim() ||
        '小红书面经笔记';
      const desc = String(apiCard?.desc || modalState?.detailDesc || '').trim();
      const author = String(apiCard?.user?.nickname || modalState?.author || cand.author || '').trim();
      const publishDate =
        normalizeXhsDateHint(apiCard?.time || apiCard?.last_update_time) ||
        normalizeXhsDateHint(modalState?.dateText) ||
        cand.publishDate ||
        formatLocalYmd(new Date());

      const apiTags = (apiCard?.tag_list || [])
        .map((t) => String(t?.name || '').trim())
        .filter(Boolean);
      const hashTags = extractHashtagsFromText(`${title}\n${desc}`);
      const mergedTags = Array.from(
        new Set([...apiTags, ...(Array.isArray(modalState?.tags) ? modalState.tags : []), ...hashTags])
      );

      const rawImgUrls = apiCard
        ? extractImageUrlsFromFeedCard(apiCard)
        : Array.isArray(modalState?.imgs)
          ? (modalState.imgs as string[])
          : [];

      // Close modal naturally like a human before downloading images / running AI
      await this.closeDetailModal(win);

      // Smart OCR gating: only download images when text is short, multi-slide, or explicitly points to images
      const imageDataUrls: string[] = [];
      if (shouldDownloadXhsImages(desc, rawImgUrls.length)) {
        for (const imgUrl of rawImgUrls.slice(0, 6)) {
          const dataUrl = await fetchImageAsDataUrl({
            platform: 'xiaohongshu',
            imageUrl: imgUrl,
            referer: 'https://www.xiaohongshu.com/',
          });
          if (dataUrl) imageDataUrls.push(dataUrl);
        }
      }

      if (desc.length > 0 || imageDataUrls.length > 0) {
        const raw: RawPostInput = {
          platform: 'xiaohongshu',
          postId: cand.postId,
          url: `https://www.xiaohongshu.com/explore/${cand.noteId}`,
          title,
          content: desc,
          author,
          publishDate,
          topicTags: mergedTags,
          imageDataUrls: imageDataUrls.length > 0 ? imageDataUrls : undefined,
          matchedKeyword: params.keyword,
        };
        fetchedCount += 1;
        await params.onNoteFetched(cand, raw);
      } else {
        params.onNoteWarning?.(cand, '未能读取到笔记正文或配图，已跳过');
      }

      if (i < survivors.length - 1 && !params.isCancelled?.()) {
        await randomJitter(2200, 3800);
      }
    }

    return { scannedCount: candidates.length, fetchedCount };
  }

  private async closeDetailModal(win: BrowserWindow): Promise<void> {
    try {
      await win.webContents.executeJavaScript(`
        (() => {
          const closeBtn = document.querySelector('.close-circle, .close-box, [class*="close-mask"]');
          if (closeBtn) {
            closeBtn.click();
          } else {
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }));
          }
        })();
      `);
      await sleep(450);

      // Verify modal closed cleanly; fallback to Escape once more if still open
      const stillOpen = await win.webContents.executeJavaScript(
        `Boolean(document.querySelector('#noteContainer, .note-detail-mask'))`
      );
      if (stillOpen) {
        await win.webContents.executeJavaScript(
          `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }))`
        );
        await sleep(400);
      }
    } catch {
      // ignore modal close errors
    }
  }

  destroy(): void {
    if (this.win && !this.win.isDestroyed()) {
      if (this.cdpAttached) {
        try {
          this.win.webContents.debugger.detach();
        } catch {
          // ignore
        }
      }
      this.win.destroy();
    }
    this.win = null;
    this.cdpAttached = false;
    this.pendingReqs.clear();
    this.searchMetaById.clear();
    this.feedById.clear();
  }
}

/**
 * Single-URL fetch (used when user pastes a Xiaohongshu share link or URL manually).
 * Attaches CDP to prefer official `/api/sns/web/v1/feed` JSON, with `__INITIAL_STATE__` and DOM fallbacks.
 */
export async function fetchXiaohongshuNote(
  rawUrl: string,
  matchedKeyword?: string,
  sharedWin?: BrowserWindow
): Promise<RawPostInput> {
  const url = normalizeXhsExploreUrl(rawUrl);
  const ownsWindow = !sharedWin || sharedWin.isDestroyed();
  const win = ownsWindow ? createWorkerWindow('xiaohongshu') : sharedWin!;
  let attachedLocalCdp = false;
  let capturedFeedCard: XhsFeedNoteCard | null = null;
  let feedRiskError: XhsApiErrorInfo | null = null;

  try {
    if (ownsWindow) {
      await loadUrlWithTimeout(win, 'about:blank', 10_000, 0);
      try {
        win.webContents.debugger.attach('1.3');
        await Promise.race([
          win.webContents.debugger.sendCommand('Network.enable'),
          new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), 6000)),
        ]);
        attachedLocalCdp = true;
        const pending = new Map<string, { url: string; status: number }>();
        win.webContents.debugger.on('message', async (_ev, method, params) => {
          if (method === 'Network.responseReceived') {
            const u = String(params?.response?.url || '');
            if (u.includes('/api/sns/web/v1/feed')) {
              pending.set(String(params.requestId), { url: u, status: Number(params?.response?.status || 0) });
            }
          } else if (method === 'Network.loadingFinished') {
            const id = String(params?.requestId || '');
            const info = pending.get(id);
            if (!info) return;
            pending.delete(id);
            try {
              const b = await win.webContents.debugger.sendCommand('Network.getResponseBody', { requestId: id });
              const text = b.base64Encoded ? Buffer.from(b.body, 'base64').toString('utf8') : String(b.body || '');
              const j = JSON.parse(text) as {
                code?: number;
                success?: boolean;
                msg?: string;
                data?: { items?: Array<{ note_card?: XhsFeedNoteCard }> };
              };
              if (j.success === false || isRiskApiCode(j.code, info.status)) {
                feedRiskError = { status: info.status, code: j.code, msg: j.msg, url: info.url };
              }
              const nc = j?.data?.items?.[0]?.note_card;
              if (nc) capturedFeedCard = nc;
            } catch {
              // ignore
            }
          }
        });
      } catch {
        attachedLocalCdp = false;
      }
    }

    await loadUrlWithTimeout(
      win,
      url,
      28_000,
      1,
      'https://www.xiaohongshu.com/explore'
    );
    await sleep(3200);

    const extracted = await win.webContents.executeJavaScript(`
      (() => {
        function unwrap(v) {
          if (!v || typeof v !== 'object') return v;
          return v._rawValue ?? v._value ?? v;
        }

        const bodyText = document.body?.innerText || '';
        const href = location.href || '';
        const hasCaptchaEl = Boolean(
          document.querySelector('.red-captcha, [class*="captcha-container"], [class*="verify-modal"]')
        );
        if (/\\/website-login\\/captcha|\\/security/i.test(href) || hasCaptchaEl) {
          return { status: 'captcha', finalUrl: href };
        }
        if (/当前笔记暂时无法浏览|笔记不存在|页面不见了/.test(bodyText.slice(0, 600)) && !document.querySelector('#detail-desc, #detail-title')) {
          return { status: 'not_found', finalUrl: href };
        }

        let title = '';
        let desc = '';
        let author = '';
        let publishTime = '';
        const imgUrls = [];
        const topicTags = [];

        const urlIdMatch = href.match(/\\/(?:explore|discovery\\/item|search_result)\\/([a-f0-9]{16,32})/i);
        const targetId = urlIdMatch ? urlIdMatch[1] : '';

        try {
          const map = unwrap(window.__INITIAL_STATE__?.note?.noteDetailMap);
          if (map && typeof map === 'object') {
            const preferredKey = targetId && map[targetId]?.note ? targetId : Object.keys(map).find((k) => map[k]?.note);
            const note = preferredKey ? unwrap(map[preferredKey]?.note) : null;
            if (note) {
              title = String(note.title || '').trim();
              desc = String(note.desc || '').trim();
              author = String(note.user?.nickname || '').trim();
              publishTime = note.time || note.lastUpdateTime || '';
              if (Array.isArray(note.tagList)) {
                for (const tg of note.tagList) {
                  const n = String(tg?.name || '').trim();
                  if (n && !topicTags.includes(n)) topicTags.push(n);
                }
              }
              if (Array.isArray(note.imageList)) {
                for (const img of note.imageList) {
                  const u = img.urlDefault || img.urlPre || img.infoList?.[0]?.url || '';
                  if (u && !imgUrls.includes(u)) imgUrls.push(u);
                }
              }
            }
          }
        } catch (e) {}

        if (!title) {
          const tEl = document.querySelector('#detail-title, .note-content .title');
          const domTitle = (tEl?.textContent || '').trim();
          const docTitle = (document.title || '')
            .replace(/\\s*-\\s*小红书.*$/, '')
            .replace(/^小红书.*$/, '')
            .trim();
          title = domTitle || docTitle;
        }
        if (!desc) {
          const descEl = document.querySelector('#detail-desc, .note-content .desc, .note-text');
          desc = (descEl?.innerText || '').trim();
        }

        const tagLinks = Array.from(document.querySelectorAll('#detail-desc a.tag, a#hash-tag, .note-content a[href*="/search_result"]'));
        for (const a of tagLinks) {
          const t = (a.textContent || '').replace(/^#+|#+$/g, '').trim();
          if (t && t.length <= 24 && !topicTags.includes(t)) topicTags.push(t);
        }

        if (!publishTime) {
          const dateEl = document.querySelector('.bottom-container .date, .note-content .date, .date');
          publishTime = (dateEl?.textContent || '').trim();
        }

        if (imgUrls.length === 0) {
          const domImgs = Array.from(
            document.querySelectorAll('.swiper-slide:not(.swiper-slide-duplicate) img, .note-slider-img, .media-container img')
          );
          for (const img of domImgs) {
            const src = img.getAttribute('src') || '';
            if (src && !src.includes('avatar') && !imgUrls.includes(src)) {
              imgUrls.push(src);
            }
          }
        }

        return {
          status: 'ok',
          finalUrl: href,
          title,
          desc,
          author,
          publishTime,
          topicTags,
          imgUrls: imgUrls.slice(0, 6)
        };
      })();
    `);

    const riskErr = feedRiskError as XhsApiErrorInfo | null;
    if (extracted?.status === 'captcha' || (riskErr && isRiskApiCode(riskErr.code, riskErr.status))) {
      const verifyUrl = extracted?.finalUrl || url;
      setLastVerificationUrl('xiaohongshu', verifyUrl);
      throw new PlatformAuthError(
        'xiaohongshu',
        'captcha_required',
        '小红书笔记页触发安全验证，请在「平台连接」打开小红书窗口（会自动跳转待验证页）完成后重试',
        verifyUrl
      );
    }
    if (extracted?.status === 'not_found' && !capturedFeedCard) {
      throw new Error('该小红书笔记暂无法浏览（请粘贴从小红书 App/网页复制的含 xsec_token 的完整链接）');
    }

    const apiCard = capturedFeedCard as XhsFeedNoteCard | null;
    const rawImgUrls = apiCard
      ? extractImageUrlsFromFeedCard(apiCard)
      : ((extracted.imgUrls || []) as string[]);

    const finalUrl = extracted.finalUrl || url;
    const desc = String(apiCard?.desc || extracted.desc || '').trim();
    const title = String(apiCard?.title || extracted.title || '').trim() || '小红书面经笔记';
    const author = String(apiCard?.user?.nickname || extracted.author || '').trim();
    const publishDate =
      normalizeXhsDateHint(apiCard?.time || apiCard?.last_update_time) ||
      normalizeXhsDateHint(extracted.publishTime) ||
      formatLocalYmd(new Date());

    const apiTags = (apiCard?.tag_list || [])
      .map((t) => String(t?.name || '').trim())
      .filter(Boolean);
    const hashTagsFromDesc = extractHashtagsFromText(`${title}\n${desc}`);
    const mergedTags = Array.from(
      new Set([...apiTags, ...(Array.isArray(extracted.topicTags) ? extracted.topicTags : []), ...hashTagsFromDesc])
    );

    const imageDataUrls: string[] = [];
    if (shouldDownloadXhsImages(desc, rawImgUrls.length)) {
      for (const imgUrl of rawImgUrls.slice(0, 6)) {
        const dataUrl = await fetchImageAsDataUrl({
          platform: 'xiaohongshu',
          imageUrl: imgUrl,
          referer: 'https://www.xiaohongshu.com/',
        });
        if (dataUrl) imageDataUrls.push(dataUrl);
      }
    }

    const noteId = extractXhsNoteId(finalUrl);
    return {
      platform: 'xiaohongshu',
      postId: extractXhsPostId(finalUrl),
      url: noteId ? `https://www.xiaohongshu.com/explore/${noteId}` : finalUrl,
      title,
      content: desc,
      author,
      publishDate,
      topicTags: mergedTags,
      imageDataUrls: imageDataUrls.length > 0 ? imageDataUrls : undefined,
      matchedKeyword,
    };
  } finally {
    if (attachedLocalCdp && !win.isDestroyed()) {
      try {
        win.webContents.debugger.detach();
      } catch {
        // ignore
      }
    }
    if (ownsWindow && !win.isDestroyed()) win.destroy();
  }
}
