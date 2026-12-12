import crypto from 'node:crypto';
import type { RawPostInput } from '../../shared/types';
import {
  formatLocalYmd,
  isDateBefore,
  isDateInRange,
  parseFlexibleDate,
} from '../../shared/dateRange';
import {
  createWorkerWindow,
  fetchImageAsDataUrl,
  loadUrlWithTimeout,
  PlatformAuthError,
  sleep,
} from './sessionManager';

export interface SearchCandidate {
  platform: 'nowcoder';
  postId: string;
  title: string;
  url: string;
  publishDate?: string;
  snippet?: string;
  companyHints?: string[];
  topicTags?: string[];
  hasInterviewExp?: boolean;
}

export interface NowcoderSearchOptions {
  limit?: number;
  startDate?: string;
  endDate?: string;
  maxPages?: number;
  isAlreadySeen?: (postId: string) => boolean;
  onDuplicateSkipped?: () => void;
}

const NON_INTERVIEW_TITLE_AD =
  /简历怎么写|简历真不能乱写|内推码|有偿|保过|辅导班|训练营|秋春招自述|求捞|许愿oc|接好运|还愿|offer选择|offer对比|薪资对比|含完整答案|建议收藏|高频考点|高频题总结|高频面试题|提炼出\d+道|过滤了上百套|方法论|第一道坎|到底怎么选|到底啥关系|华为od|运维工程师|测试开发|测开|客户端开发|游戏客户端|数据开发|离线数仓|嵌入式|网安|信安|产品经理|pe产品工程师|算法岗/i;
const PURE_FRONTEND_ONLY = /(?:前端开发|前端实习|web前端|前端一面|前端二面)/i;
const TARGET_DEV_OVERRIDE = /(?:ai全栈|ai\s*全栈|agent|大模型应用|后端|服务端|java)/i;
const INTERVIEW_TITLE_SIGNAL =
  /面经|凉经|一面|二面|三面|四面|终面|hr面|技术面|实习面|秋招面|校招面|面试|手撕|八股|拷打/i;

export function extractNowcoderUrl(input: string): string | null {
  const match = input.match(/https?:\/\/(?:www\.|m\.)?nowcoder\.com\/[^\s"'<>）)]+/i);
  return match ? match[0].replace(/[.,;!?，。；！？]+$/, '') : null;
}

export function extractNowcoderPostId(url: string): string {
  const feedMatch = url.match(/\/feed\/main\/detail\/([a-zA-Z0-9]+)/i);
  if (feedMatch) return `feed_${feedMatch[1]}`;
  const discussMatch = url.match(/\/discuss\/(\d+)/i);
  if (discussMatch) return `discuss_${discussMatch[1]}`;
  const contentMatch = url.match(/\/(?:share|interview|post)\/([a-zA-Z0-9_-]+)/i);
  if (contentMatch) return `nc_${contentMatch[1]}`;
  return `nc_${crypto.createHash('md5').update(url).digest('hex').slice(0, 12)}`;
}

/**
 * Maps a raw NowCoder `/api/sparta/pc/search` record into a valid canonical URL & metadata.
 * - contentType=74 / momentData  -> https://www.nowcoder.com/feed/main/detail/<uuid>
 * - contentType=250 / contentData -> https://www.nowcoder.com/discuss/<id>
 */
export function normalizeNowcoderSearchRecord(rec: Record<string, unknown>): {
  url: string;
  title: string;
  publishTime: unknown;
  snippet: string;
  topicTags: string[];
  hasInterviewExp: boolean;
  isAd: boolean;
} | null {
  const d = (rec.data as Record<string, unknown>) || rec;
  const momentData = d.momentData as Record<string, unknown> | undefined;
  const contentData = d.contentData as Record<string, unknown> | undefined;
  const contentType = Number(d.contentType || 0);
  const subjectData = Array.isArray(d.subjectData)
    ? (d.subjectData as Array<Record<string, unknown>>)
    : [];
  const topicTags = subjectData
    .map((s) => String(s?.content || '').trim())
    .filter(Boolean);
  const hasInterviewExp = Boolean(d.interviewExp);

  let url = '';
  let rawTitle = '';
  let rawContent = '';
  let publishTime: unknown = null;
  let isAd = false;

  if (contentData && (contentType === 250 || contentData.entityType === 8 || contentData.id)) {
    const id = contentData.id || d.contentId;
    if (!id) return null;
    url = `https://www.nowcoder.com/discuss/${id}`;
    rawTitle = String(contentData.title || contentData.newTitle || '').trim();
    rawContent = String(contentData.content || contentData.newContent || '').trim();
    publishTime = contentData.createTime || contentData.showTime || contentData.editTime || null;
    isAd = Boolean(contentData.recommendAd);
  } else if (momentData && momentData.uuid) {
    url = `https://www.nowcoder.com/feed/main/detail/${momentData.uuid}`;
    rawTitle = String(momentData.title || momentData.newTitle || '').trim();
    rawContent = String(momentData.content || momentData.newContent || '').trim();
    publishTime = momentData.createdAt || momentData.showTime || momentData.editTime || null;
  } else {
    return null;
  }

  const cleanText = (s: string) =>
    s
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const title = cleanText(rawTitle) || cleanText(rawContent).slice(0, 80);
  const snippet = cleanText(rawContent).slice(0, 320);

  return {
    url,
    title: title.slice(0, 140),
    publishTime,
    snippet,
    topicTags,
    hasInterviewExp,
    isAd,
  };
}

export async function searchNowcoder(
  keyword: string,
  limitOrOptions: number | NowcoderSearchOptions = 8
): Promise<SearchCandidate[]> {
  const opts: NowcoderSearchOptions =
    typeof limitOrOptions === 'number' ? { limit: limitOrOptions } : limitOrOptions;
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
  const defaultMaxPages =
    spanDays >= 45 ? 25 : spanDays >= 14 ? 18 : opts.startDate ? 12 : 4;
  const maxPages = opts.maxPages ?? defaultMaxPages;

  const win = createWorkerWindow('nowcoder');
  try {
    const searchUrl = `https://www.nowcoder.com/search/all?query=${encodeURIComponent(keyword)}&type=all&searchTypeParam=all&order=create`;
    await loadUrlWithTimeout(win, searchUrl, 25_000);
    await sleep(2200);

    const startMs = opts.startDate ? new Date(`${opts.startDate}T00:00:00`).getTime() : 0;
    const endMs = opts.endDate ? new Date(`${opts.endDate}T23:59:59`).getTime() : 0;

    const rawResult = await win.webContents.executeJavaScript(`
      (async () => {
        const bodyText = document.body?.innerText || '';
        if (/安全验证|滑动验证|人机验证/.test(bodyText.slice(0, 500))) {
          return { captcha: true, pages: [], domItems: [] };
        }

        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        const pages = [];
        const maxPages = ${maxPages};
        const targetCandidateFloor = Math.max(${limit} * 4, 36);
        const startMs = ${startMs};
        const endMs = ${endMs};
        const signalRe = /面经|凉经|一面|二面|三面|四面|终面|hr面|技术面|面试|手撕|八股|拷打/i;
        let collectedInWindow = 0;

        for (let page = 1; page <= maxPages; page++) {
          try {
            const resp = await fetch('https://gw-c.nowcoder.com/api/sparta/pc/search', {
              method: 'POST',
              credentials: 'include',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                type: 'all',
                query: ${JSON.stringify(keyword)},
                page,
                tag: [],
                order: 'create',
                gioParams: {}
              })
            });
            if (!resp.ok) break;
            const json = await resp.json();
            const records = json?.data?.records || [];
            if (!records.length) break;

            let pageDated = 0;
            let pageOlder = 0;
            const slim = records.map((r) => {
              const d = r?.data || {};
              const ts = Number(
                d.momentData?.createdAt ||
                d.momentData?.showTime ||
                d.contentData?.createTime ||
                d.contentData?.showTime ||
                0
              );
              const titleText = String(
                d.contentData?.title || d.contentData?.newTitle || d.momentData?.title || d.momentData?.newTitle || ''
              );
              const isLikelyInterview =
                !d.contentData?.recommendAd && (Boolean(d.interviewExp) || signalRe.test(titleText));
              if (ts > 1000000000000) {
                pageDated += 1;
                if (startMs > 0 && ts < startMs) {
                  pageOlder += 1;
                } else if ((endMs === 0 || ts <= endMs) && isLikelyInterview) {
                  collectedInWindow += 1;
                }
              } else if (isLikelyInterview) {
                collectedInWindow += 1;
              }
              return {
                data: {
                  contentId: d.contentId,
                  contentType: d.contentType,
                  interviewExp: d.interviewExp ? { message: d.interviewExp.message } : null,
                  subjectData: Array.isArray(d.subjectData)
                    ? d.subjectData.map((s) => ({ content: s?.content || '' }))
                    : [],
                  momentData: d.momentData
                    ? {
                        uuid: d.momentData.uuid,
                        title: d.momentData.title,
                        newTitle: d.momentData.newTitle,
                        content: (d.momentData.content || '').slice(0, 400),
                        createdAt: d.momentData.createdAt,
                        showTime: d.momentData.showTime,
                        editTime: d.momentData.editTime
                      }
                    : null,
                  contentData: d.contentData
                    ? {
                        id: d.contentData.id,
                        uuid: d.contentData.uuid,
                        entityType: d.contentData.entityType,
                        title: d.contentData.title,
                        newTitle: d.contentData.newTitle,
                        content: (d.contentData.content || '').slice(0, 400),
                        createTime: d.contentData.createTime,
                        showTime: d.contentData.showTime,
                        editTime: d.contentData.editTime,
                        recommendAd: d.contentData.recommendAd
                      }
                    : null
                }
              };
            });
            pages.push(slim);

            const totalPage = Number(json?.data?.totalPage || 1);
            if (page >= totalPage) break;
            if (collectedInWindow >= targetCandidateFloor) break;
            if (startMs > 0 && pageDated >= 5 && pageOlder === pageDated) break;
            await wait(900);
          } catch (e) {
            break;
          }
        }

        // DOM fallback links if API failed completely
        const domItems = [];
        if (pages.length === 0) {
          const seenHref = new Set();
          const anchors = Array.from(document.querySelectorAll('a[href*="/feed/main/detail/"], a[href*="/discuss/"]'));
          for (const a of anchors) {
            const href = (a.href || '').split('?')[0].split('#')[0];
            if (!href || seenHref.has(href)) continue;
            const title = (a.innerText || '').trim().replace(/\\s+/g, ' ');
            if (title.length < 4) continue;
            seenHref.add(href);
            domItems.push({ url: href, title: title.slice(0, 140) });
          }
        }

        return { captcha: false, pages, domItems };
      })();
    `);

    if (rawResult?.captcha) {
      throw new PlatformAuthError(
        'nowcoder',
        'captcha_required',
        '牛客网触发安全验证，请在「平台连接」打开牛客窗口手动完成验证后再试'
      );
    }

    const candidates: SearchCandidate[] = [];
    const seenUrls = new Set<string>();

    for (const pageRecs of (rawResult?.pages || []) as Array<Array<Record<string, unknown>>>) {
      let pageDatedCount = 0;
      let pageOlderCount = 0;

      for (const rec of pageRecs) {
        const norm = normalizeNowcoderSearchRecord(rec);
        if (!norm || norm.isAd || seenUrls.has(norm.url)) continue;

        const parsedDate = parseFlexibleDate(norm.publishTime);
        if (parsedDate) {
          pageDatedCount += 1;
          if (opts.startDate && isDateBefore(parsedDate, opts.startDate)) {
            pageOlderCount += 1;
            continue;
          }
          if ((opts.startDate || opts.endDate) && !isDateInRange(parsedDate, opts.startDate, opts.endDate)) {
            continue;
          }
        }

        // Filter obvious resume/course ads and off-track roles (keep Java/后端/Agent/AI全栈)
        if (
          NON_INTERVIEW_TITLE_AD.test(norm.title) ||
          (PURE_FRONTEND_ONLY.test(norm.title) && !TARGET_DEV_OVERRIDE.test(norm.title))
        ) {
          continue;
        }
        // Keep posts that either have NowCoder's official interviewExp badge OR interview signal
        const hasSignal =
          norm.hasInterviewExp ||
          INTERVIEW_TITLE_SIGNAL.test(`${norm.title} ${norm.topicTags.join(' ')} ${norm.snippet}`);
        if (!hasSignal) continue;

        seenUrls.add(norm.url);
        const postId = extractNowcoderPostId(norm.url);
        // Skip already-seen posts BEFORE counting against the keyword limit so wider date-range runs
        // automatically dive past recently collected days into older days!
        if (opts.isAlreadySeen?.(postId)) {
          opts.onDuplicateSkipped?.();
          continue;
        }
        candidates.push({
          platform: 'nowcoder',
          postId,
          title: norm.title || '牛客面经',
          url: norm.url,
          publishDate: parsedDate ?? undefined,
          snippet: norm.snippet,
          topicTags: norm.topicTags,
          hasInterviewExp: norm.hasInterviewExp,
        });
        // Collect up to limit * 2 unseen candidates so Stage A triage still leaves up to `limit` survivors
        if (candidates.length >= Math.max(limit * 2, limit + 4)) break;
      }

      if (candidates.length >= Math.max(limit * 2, limit + 4)) break;
      // Stop paginating once an entire page is strictly older than requested startDate
      if (opts.startDate && pageDatedCount >= 5 && pageOlderCount === pageDatedCount) {
        break;
      }
    }

    // Fallback to DOM links if API produced nothing
    if (candidates.length === 0 && Array.isArray(rawResult?.domItems)) {
      for (const item of rawResult.domItems as Array<{ url: string; title: string }>) {
        if (seenUrls.has(item.url)) continue;
        seenUrls.add(item.url);
        candidates.push({
          platform: 'nowcoder',
          postId: extractNowcoderPostId(item.url),
          title: item.title,
          url: item.url,
        });
        if (candidates.length >= limit) break;
      }
    }

    return candidates;
  } finally {
    if (!win.isDestroyed()) win.destroy();
  }
}

export async function fetchNowcoderPost(
  url: string,
  matchedKeyword?: string
): Promise<RawPostInput> {
  const win = createWorkerWindow('nowcoder');
  try {
    await loadUrlWithTimeout(win, url, 25_000);
    await sleep(2200);

    const extracted = await win.webContents.executeJavaScript(`
      (async () => {
        const bodyText = document.body?.innerText || '';
        if (/安全验证|滑动验证|人机验证/.test(bodyText.slice(0, 600))) {
          return { captcha: true };
        }
        if (/内容不存在|该内容不存在|帖子已被删除|页面不见了|404/.test(bodyText.slice(0, 500))) {
          return { notFound: true };
        }

        let title = '';
        let content = '';
        let author = '';
        let publishDate = '';
        const companyHints = [];
        const topicTags = [];
        const imageUrls = [];

        function htmlToCleanText(html) {
          if (!html) return '';
          const div = document.createElement('div');
          div.innerHTML = html
            .replace(/<br\\s*\\/?>/gi, '\\n')
            .replace(/<\\/(p|div|li|h[1-6]|tr)>/gi, '\\n');

          // Extract NowCoder official subject/company/role anchor tags before stripping
          const anchors = Array.from(div.querySelectorAll('a[nc-subject-type], a.subject, a[href*="/enterprise/"]'));
          for (const a of anchors) {
            const rawTag = (a.textContent || '').replace(/^#+|#+$/g, '').trim();
            if (!rawTag) continue;
            const subType = a.getAttribute('nc-subject-type');
            const href = a.getAttribute('href') || '';
            if (subType === '2' || href.includes('/enterprise/')) {
              if (!companyHints.includes(rawTag)) companyHints.push(rawTag);
            }
            if (!topicTags.includes(rawTag)) topicTags.push(rawTag);
          }

          // Collect images embedded inside post body
          const imgs = Array.from(div.querySelectorAll('img'));
          for (const img of imgs) {
            const src = img.getAttribute('src') || '';
            if (src && !src.includes('emoji') && !src.includes('/head/') && !imageUrls.includes(src)) {
              imageUrls.push(src);
            }
          }

          return (div.innerText || div.textContent || '')
            .replace(/\\u00a0/g, ' ')
            .replace(/\\n{3,}/g, '\\n\\n')
            .trim();
        }

        // Strategy 1 (Primary & Exact): window.__INITIAL_STATE__.prefetchData[*].ssrCommonData.contentData
        let usedSsr = false;
        try {
          const pd = window.__INITIAL_STATE__?.prefetchData || {};
          for (const val of Object.values(pd)) {
            const ssr = val?.ssrCommonData;
            const cd = ssr?.contentData;
            if (!cd || typeof cd !== 'object') continue;

            usedSsr = true;
            title = String(cd.title || cd.newTitle || '').trim();
            author = String(cd.userBrief?.nickname || '').trim();
            publishDate = String(cd.createdAt || cd.createTime || cd.editTime || cd.showTime || '');

            // Extract richText (includes official #company# tags!) and content
            const richClean = htmlToCleanText(cd.richText || '');
            const plainClean = htmlToCleanText(cd.content || cd.newContent || '');
            content = richClean.length >= plainClean.length ? richClean : plainClean;

            if (Array.isArray(cd.contentImageUrls)) {
              for (const u of cd.contentImageUrls) {
                if (typeof u === 'string' && u && !imageUrls.includes(u)) imageUrls.push(u);
              }
            }
            if (Array.isArray(cd.imgMoment?.imgUrls)) {
              for (const u of cd.imgMoment.imgUrls) {
                if (typeof u === 'string' && u && !imageUrls.includes(u)) imageUrls.push(u);
              }
            }
            if (Array.isArray(ssr?.subjectData)) {
              for (const s of ssr.subjectData) {
                const name = String(s?.content || '').trim();
                if (!name) continue;
                if (s?.subjectType === 2 && !companyHints.includes(name)) companyHints.push(name);
                if (!topicTags.includes(name)) topicTags.push(name);
              }
            }
            if (cd.companyName && !companyHints.includes(cd.companyName)) {
              companyHints.push(String(cd.companyName));
            }
            break;
          }
        } catch (e) {}

        // Strategy 2: Clean DOM extraction ONLY when SSR data wasn't available
        // (NEVER scan sidebar/comments .el-main enterprise links when SSR succeeded!)
        if (!title) {
          const h1 = document.querySelector('main h1, article h1, h1');
          const h1Text = (h1?.textContent || '').trim();
          const ogTitle = (document.querySelector('meta[property="og:title"]')?.getAttribute('content') || '')
            .replace(/_牛客网.*$/, '')
            .trim();
          const docTitle = (document.title || '').replace(/_牛客网.*$/, '').trim();
          title = (h1Text.length >= 3 ? h1Text : ogTitle || docTitle).trim();
        }

        const mainRoot = document.querySelector('article, .nc-slate-editor-content, .nc-post-content') || document.body;
        if (!usedSsr) {
          const domSubjectLinks = Array.from(
            mainRoot.querySelectorAll('a[href*="/enterprise/"], a[nc-subject-type="2"], a[href*="/creation/subject/"]')
          );
          for (const a of domSubjectLinks.slice(0, 10)) {
            const t = (a.textContent || '').replace(/^#+|#+$/g, '').trim();
            if (!t || t.length > 24) continue;
            if ((a.getAttribute('href') || '').includes('/enterprise/') || a.getAttribute('nc-subject-type') === '2') {
              if (!companyHints.includes(t)) companyHints.push(t);
            }
            if (!topicTags.includes(t)) topicTags.push(t);
          }
        }

        if (!content || content.length < 30) {
          const contentSelectors = [
            '.nc-slate-editor-content',
            '.nc-post-content',
            '.post-topic-des',
            '.feed-content-text',
            '.vue-markdown-body',
            'article'
          ];
          for (const sel of contentSelectors) {
            const el = mainRoot.querySelector(sel);
            if (el && (el.innerText || '').trim().length > content.length) {
              content = el.innerText.trim();
            }
          }
        }

        // Clean fallback: cut off comments & related recommendations if we had to use mainRoot
        if (!content || content.length < 30) {
          const mainText = (mainRoot.innerText || '').trim();
          const cutIdx = mainText.search(/\\n(?:一键发评|全部评论|畅所欲言吧|相关推荐)\\b/);
          content = (cutIdx > 60 ? mainText.slice(0, cutIdx) : mainText.slice(0, 5000)).trim();
        }

        if (!publishDate) {
          const dateMatch = bodyText.match(/(20\\d{2}-\\d{2}-\\d{2}|\\d{2}-\\d{2}\\s+\\d{2}:\\d{2}|\\d+天前|昨天|今天|\\d+小时前)/);
          if (dateMatch) publishDate = dateMatch[1];
        }

        return {
          captcha: false,
          notFound: false,
          finalUrl: location.href,
          title,
          content,
          author,
          publishDate,
          companyHints,
          topicTags,
          imageUrls: imageUrls.slice(0, 4)
        };
      })();
    `);

    if (extracted?.captcha) {
      throw new PlatformAuthError(
        'nowcoder',
        'captcha_required',
        '牛客详情页触发安全验证，请在「平台连接」窗口手动验证后重试'
      );
    }
    if (extracted?.notFound) {
      throw new Error('该牛客帖子不存在或已被删除');
    }

    // Download embedded post images in main process (zero CORS issues)
    const imageDataUrls: string[] = [];
    for (const imgUrl of (extracted.imageUrls || []) as string[]) {
      const dataUrl = await fetchImageAsDataUrl({
        platform: 'nowcoder',
        imageUrl: imgUrl,
        referer: 'https://www.nowcoder.com/',
      });
      if (dataUrl) imageDataUrls.push(dataUrl);
    }

    const finalUrl = extracted.finalUrl || url;
    return {
      platform: 'nowcoder',
      postId: extractNowcoderPostId(finalUrl),
      url: finalUrl,
      title: String(extracted.title || '牛客面经').trim(),
      content: String(extracted.content || '').trim(),
      author: String(extracted.author || '').trim(),
      publishDate: parseFlexibleDate(extracted.publishDate) || formatLocalYmd(new Date()),
      companyHints: Array.isArray(extracted.companyHints) ? extracted.companyHints : [],
      topicTags: Array.isArray(extracted.topicTags) ? extracted.topicTags : [],
      imageDataUrls,
      matchedKeyword,
    };
  } finally {
    if (!win.isDestroyed()) win.destroy();
  }
}
