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
  sleep,
} from './sessionManager';

export interface XhsSearchCandidate {
  platform: 'xiaohongshu';
  postId: string;
  title: string;
  url: string;
  publishDate?: string;
  hasToken?: boolean;
}

export interface XhsSearchOptions {
  limit?: number;
  startDate?: string;
  endDate?: string;
  maxScrolls?: number;
}

const XHS_SPAM_TITLE =
  /卖课|训练营|辅导班|私信领取|资料领取|加微信|有偿|保过|内推码|求捞|许愿oc|接好运|还愿|offer选择|offer对比|薪资对比|含完整答案|建议收藏|高频考点|高频题总结|高频面试题|华为od|运维工程师|测试开发|测开|客户端开发|游戏客户端|数据开发|离线数仓|嵌入式|网安|信安|产品经理|pe产品工程师|算法岗/i;
const XHS_PURE_FRONTEND = /(?:前端开发|前端实习|web前端|前端一面|前端二面)/i;
const XHS_TARGET_DEV = /(?:ai全栈|ai\s*全栈|agent|大模型应用|后端|服务端|java)/i;
const XHS_INTERVIEW_SIGNAL =
  /面经|凉经|一面|二面|三面|终面|hr面|技术面|实习|秋招|面试|八股|手撕|拷打|java|agent|后端|全栈|大模型应用|rag|mcp/i;

export function extractXhsUrl(input: string): string | null {
  const match = input.match(
    /https?:\/\/(?:www\.)?(?:xiaohongshu\.com|xhslink\.com)\/[^\s"'<>）)]+/i
  );
  return match ? match[0].replace(/[.,;!?，。；！？]+$/, '') : null;
}

export function extractXhsPostId(url: string): string {
  const m = url.match(/\/(?:explore|discovery\/item|search_result)\/([a-f0-9]{16,32})/i);
  if (m) return `xhs_${m[1]}`;
  return `xhs_${crypto.createHash('md5').update(url.split('?')[0]).digest('hex').slice(0, 12)}`;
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

export async function searchXiaohongshu(
  keyword: string,
  limitOrOptions: number | XhsSearchOptions = 6,
  sharedWin?: BrowserWindow
): Promise<XhsSearchCandidate[]> {
  const opts: XhsSearchOptions =
    typeof limitOrOptions === 'number' ? { limit: limitOrOptions } : limitOrOptions;
  const limit = opts.limit ?? 6;
  const maxScrolls = Math.min(4, opts.maxScrolls ?? (opts.startDate ? 3 : 1));

  const auth = await getPlatformAuthStatus('xiaohongshu');
  if (!auth.loggedIn) {
    throw new PlatformAuthError(
      'xiaohongshu',
      'needs_auth',
      '尚未登录小红书，请先前往「平台连接」扫码登录小红书'
    );
  }

  const ownsWindow = !sharedWin || sharedWin.isDestroyed();
  const win = ownsWindow ? createWorkerWindow('xiaohongshu') : sharedWin!;
  try {
    const searchUrl = `https://www.xiaohongshu.com/search_result?keyword=${encodeURIComponent(keyword)}&source=web_search_result_notes`;
    await loadUrlWithTimeout(win, searchUrl, 28_000, 1, 'https://www.xiaohongshu.com/explore');
    await sleep(3200);

    const result = await win.webContents.executeJavaScript(`
      (async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        const byId = new Map();

        function unwrap(v) {
          if (!v || typeof v !== 'object') return v;
          return v._rawValue ?? v._value ?? v;
        }

        function checkBlock() {
          const bodyText = document.body?.innerText || '';
          const href = location.href || '';
          if (/security|captcha|verify/i.test(href) || /安全验证|滑块验证|请完成验证|操作过于频繁/.test(bodyText.slice(0, 800))) {
            return 'captcha';
          }
          if (document.querySelector('.login-modal, [class*="login-container"]') && !document.querySelector('section.note-item')) {
            return 'needs_auth';
          }
          return 'ok';
        }

        function upsertItem(item) {
          if (!item || !item.id) return;
          const prev = byId.get(item.id);
          if (!prev) {
            byId.set(item.id, item);
            return;
          }
          // Prefer URL containing xsec_token and non-empty title/publishHint
          const prevHasToken = prev.url.includes('xsec_token=');
          const nextHasToken = item.url.includes('xsec_token=');
          byId.set(item.id, {
            id: item.id,
            title: item.title.length > prev.title.length ? item.title : prev.title,
            url: nextHasToken && !prevHasToken ? item.url : prev.url,
            publishHint: prev.publishHint || item.publishHint,
            hasToken: prevHasToken || nextHasToken
          });
        }

        function collectCurrent() {
          // Strategy 1: Hydrated __INITIAL_STATE__ (unwrapping Vue refs safely)
          try {
            const rawFeeds = unwrap(window.__INITIAL_STATE__?.search?.feeds) || [];
            const feeds = Array.isArray(rawFeeds) ? rawFeeds : [];
            for (const rawEntry of feeds) {
              const entry = unwrap(rawEntry);
              const noteCard = unwrap(entry?.noteCard) || entry;
              const id = entry?.id || noteCard?.noteId || noteCard?.id;
              if (!id) continue;
              if (noteCard?.type === 'video') continue;
              const token = entry?.xsecToken || entry?.xsec_token || noteCard?.xsecToken || '';
              const title = String(noteCard?.displayTitle || noteCard?.title || '').trim();
              const cornerTags = Array.isArray(noteCard?.cornerTagInfo) ? noteCard.cornerTagInfo : [];
              const publishTag = cornerTags.find((t) => t?.type === 'publish_time')?.text || '';
              const url = token
                ? 'https://www.xiaohongshu.com/explore/' + id + '?xsec_token=' + encodeURIComponent(token) + '&xsec_source=pc_search'
                : 'https://www.xiaohongshu.com/explore/' + id;
              upsertItem({
                id: String(id),
                title,
                url,
                publishHint: publishTag || noteCard?.time || '',
                hasToken: Boolean(token)
              });
            }
          } catch (e) {}

          // Strategy 2: Inspect each section.note-item as a single card (preferring tokenized a.cover links!)
          const cards = Array.from(document.querySelectorAll('section.note-item'));
          for (const card of cards) {
            // Skip video notes (they have a play icon overlay)
            if (card.querySelector('.play-icon, [class*="play-icon"], svg[class*="play"]')) continue;

            const links = Array.from(card.querySelectorAll('a[href*="/explore/"], a[href*="/search_result/"]'));
            if (!links.length) continue;
            const tokenized = links.find((a) => a.href.includes('xsec_token='));
            const cover = card.querySelector('a.cover[href]');
            const chosenLink = tokenized || cover || links[0];
            const href = chosenLink.href;
            const m = href.match(/\\/(?:explore|search_result)\\/([a-f0-9]{16,32})/i);
            if (!m) continue;
            const id = m[1];
            const titleEl = card.querySelector('.title span, .title, .footer .title');
            const timeEl = card.querySelector('.time, [class*="publish"], [class*="date"]');
            const title = (titleEl?.textContent || '').trim().replace(/\\s+/g, ' ');
            upsertItem({
              id,
              title: title.slice(0, 140),
              url: href,
              publishHint: (timeEl?.textContent || '').trim(),
              hasToken: href.includes('xsec_token=')
            });
          }
        }

        const initialStatus = checkBlock();
        if (initialStatus !== 'ok') return { status: initialStatus, items: [] };

        // Try switching sort filter to "最新" so daily/recent exploration sees newest interview posts first
        try {
          const filterTrigger = Array.from(document.querySelectorAll('.filter, [class*="filter"]')).find(
            (el) => (el.textContent || '').trim() === '筛选'
          );
          if (filterTrigger) {
            filterTrigger.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
            filterTrigger.click();
            await wait(500);
          }
          const newestBtn = Array.from(document.querySelectorAll('span, div, li')).find((el) => {
            const txt = (el.textContent || '').trim();
            return txt === '最新' && el.children.length === 0;
          });
          if (newestBtn) {
            newestBtn.click();
            await wait(1800);
          }
        } catch (e) {}

        collectCurrent();

        // Gentle human-paced scrolling to gather more cards cleanly
        const maxScrolls = ${maxScrolls};
        const targetPool = Math.max(${limit} * 2, 18);
        for (let s = 0; s < maxScrolls && byId.size < targetPool; s++) {
          window.scrollBy({ top: 1050, behavior: 'smooth' });
          await wait(1600);
          const st = checkBlock();
          if (st !== 'ok') return { status: st, items: Array.from(byId.values()) };
          collectCurrent();
        }

        return { status: 'ok', items: Array.from(byId.values()) };
      })();
    `);

    if (result?.status === 'captcha') {
      throw new PlatformAuthError(
        'xiaohongshu',
        'captcha_required',
        '小红书触发了安全验证，请在「平台连接」打开内置小红书窗口手动完成验证后再同步'
      );
    }
    if (result?.status === 'needs_auth') {
      throw new PlatformAuthError(
        'xiaohongshu',
        'needs_auth',
        '小红书登录状态已失效，请前往「平台连接」重新扫码登录'
      );
    }

    const candidates: XhsSearchCandidate[] = [];
    for (const item of (result?.items || []) as Array<{
      id: string;
      title: string;
      url: string;
      publishHint?: unknown;
      hasToken?: boolean;
    }>) {
      const title = (item.title || '').trim();
      if (
        title &&
        (XHS_SPAM_TITLE.test(title) ||
          (XHS_PURE_FRONTEND.test(title) && !XHS_TARGET_DEV.test(title)))
      ) {
        continue;
      }
      if (title && !XHS_INTERVIEW_SIGNAL.test(title)) continue;

      const parsedDate = normalizeXhsDateHint(item.publishHint);
      if ((opts.startDate || opts.endDate) && parsedDate) {
        if (!isDateInRange(parsedDate, opts.startDate, opts.endDate)) {
          continue;
        }
      }

      candidates.push({
        platform: 'xiaohongshu',
        postId: `xhs_${item.id}`,
        title: title || '小红书面经笔记',
        url: item.url,
        publishDate: parsedDate ?? undefined,
        hasToken: Boolean(item.hasToken),
      });
      if (candidates.length >= limit) break;
    }

    return candidates;
  } finally {
    if (ownsWindow && !win.isDestroyed()) win.destroy();
  }
}

export async function fetchXiaohongshuNote(
  url: string,
  matchedKeyword?: string,
  sharedWin?: BrowserWindow
): Promise<RawPostInput> {
  const ownsWindow = !sharedWin || sharedWin.isDestroyed();
  const win = ownsWindow ? createWorkerWindow('xiaohongshu') : sharedWin!;
  try {
    await loadUrlWithTimeout(
      win,
      url,
      28_000,
      1,
      'https://www.xiaohongshu.com/search_result?source=web_search_result_notes'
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
        if (/security|captcha|verify/i.test(href) || /安全验证|滑块验证|请完成验证/.test(bodyText.slice(0, 800))) {
          return { status: 'captcha' };
        }
        if (/当前笔记暂时无法浏览|笔记不存在|页面不见了|404/.test(bodyText.slice(0, 600))) {
          return { status: 'not_found' };
        }

        let title = '';
        let desc = '';
        let author = '';
        let publishTime = '';
        const imgUrls = [];
        const topicTags = [];

        const urlIdMatch = href.match(/\\/(?:explore|discovery\\/item|search_result)\\/([a-f0-9]{16,32})/i);
        const targetId = urlIdMatch ? urlIdMatch[1] : '';

        // Strategy 1: __INITIAL_STATE__.note.noteDetailMap (unwrapping Vue refs safely)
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

        // Strategy 2: Clean DOM selectors (NEVER grab site chrome or comments!)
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

        // Collect visible #hash-tag links inside the note description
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

    if (extracted?.status === 'captcha') {
      throw new PlatformAuthError(
        'xiaohongshu',
        'captcha_required',
        '小红书笔记页触发安全验证，请在「平台连接」打开小红书窗口完成验证后重试'
      );
    }
    if (extracted?.status === 'not_found') {
      throw new Error('该小红书笔记暂无法浏览（可能需要登录态或带有效 xsec_token 的分享链接）');
    }

    // Download note images in Electron main process (bypasses browser CORS on xhscdn.com!)
    const imageDataUrls: string[] = [];
    for (const imgUrl of (extracted.imgUrls || []) as string[]) {
      const dataUrl = await fetchImageAsDataUrl({
        platform: 'xiaohongshu',
        imageUrl: imgUrl,
        referer: 'https://www.xiaohongshu.com/',
      });
      if (dataUrl) imageDataUrls.push(dataUrl);
    }

    const finalUrl = extracted.finalUrl || url;
    const desc = String(extracted.desc || '').trim();
    const title = String(extracted.title || '').trim() || '小红书面经笔记';
    const hashTagsFromDesc = extractHashtagsFromText(`${title}\n${desc}`);
    const mergedTags = Array.from(
      new Set([...(Array.isArray(extracted.topicTags) ? extracted.topicTags : []), ...hashTagsFromDesc])
    );

    return {
      platform: 'xiaohongshu',
      postId: extractXhsPostId(finalUrl),
      url: finalUrl,
      title,
      content: desc,
      author: String(extracted.author || '').trim(),
      publishDate: normalizeXhsDateHint(extracted.publishTime) || formatLocalYmd(new Date()),
      topicTags: mergedTags,
      imageDataUrls,
      matchedKeyword,
    };
  } finally {
    if (ownsWindow && !win.isDestroyed()) win.destroy();
  }
}
