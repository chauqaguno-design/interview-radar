import { describe, expect, it } from 'vitest';
import {
  chunkPostsForBatchExtraction,
  extractJsonFromText,
  heuristicOrganize,
  parseBatchTriageResponse,
  sanitizeStructuredInterview,
} from '../src/main/ai/organizer';
import {
  extractNowcoderPostId,
  extractNowcoderUrl,
  normalizeNowcoderSearchRecord,
} from '../src/main/connectors/nowcoder';
import {
  extractHashtagsFromText,
  extractXhsPostId,
  extractXhsUrl,
  normalizeXhsDateHint,
} from '../src/main/connectors/xiaohongshu';
import { inferCompanyFromText, normalizeCompanyName } from '../src/shared/taxonomy';

describe('organizer & URL extractors', () => {
  it('parses fenced JSON response and validates interview fields', () => {
    const llmReply = [
      '以下是提取结果：',
      '```json',
      JSON.stringify({
        isValidInterview: true,
        category: '秋招提前批',
        track: 'AI Agent',
        secondaryTracks: ['Java'],
        company: '美团',
        role: 'Agent开发',
        round: '二面',
        publishDate: '2026-12-10',
        tags: ['RAG', 'MCP', 'Java'],
        baguSections: [
          {
            domain: 'RAG检索增强',
            questions: ['1. 向量召回与 BM25 融合如何定权重？', '1. 向量召回与 BM25 融合如何定权重？'],
          },
        ],
        algorithms: ['手写 LRU 缓存'],
        scenarios: [],
        projectQuestions: ['问了自己实习做的审批流 Agent 细节'],
        notes: ['全程 45 分钟'],
      }),
      '```',
    ].join('\n');

    const obj = extractJsonFromText(llmReply);
    const cleaned = sanitizeStructuredInterview(obj, '2026-12-10');

    expect(cleaned.isValidInterview).toBe(true);
    expect(cleaned.category).toBe('秋招');
    expect(cleaned.track).toBe('Agent开发');
    expect(cleaned.secondaryTracks).toEqual(['Java后端']);
    expect(cleaned.baguSections[0].questions).toEqual(['向量召回与 BM25 融合如何定权重？']);
    expect(cleaned.projectQuestions).toEqual(['问了自己实习做的审批流 Agent 细节']);
  });

  it('rejects spam / offer bragging posts in heuristic mode', () => {
    const res = heuristicOrganize({
      platform: 'xiaohongshu',
      postId: 'xhs_spam',
      url: 'https://www.xiaohongshu.com/explore/123',
      title: '许愿OC！求捞！',
      content: '许愿字节二面过！顺便推荐训练营私信领取资料加微信保过！',
    });
    expect(res.isValidInterview).toBe(false);
  });

  it('rejects pure LLM algorithm-researcher track posts (not Agent engineering dev roles)', () => {
    const res = heuristicOrganize({
      platform: 'nowcoder',
      postId: 'feed_llm_algo',
      url: 'https://www.nowcoder.com/feed/main/detail/algo1',
      title: '某大厂 大模型算法岗 实习一面',
      content: [
        '1. 推导 Transformer 中 RoPE 位置编码的外推原理？',
        '2. 手撕 Attention 与 Flash Attention 推导细节',
        '3. SFT 微调和 RLHF / GRPO / DPO 各自损失函数有什么区别？',
        '4. DeepSpeed ZeRO 优化三个阶段的显存占用公式？',
      ].join('\n'),
    });
    expect(res.isValidInterview).toBe(false);
    expect(res.rejectReason).toContain('算法岗');
  });

  it('separates project questions, strips inline answers, and classifies Java + Agent domains', () => {
    const res = heuristicOrganize({
      platform: 'nowcoder',
      postId: 'feed_abc',
      url: 'https://www.nowcoder.com/feed/main/detail/abc',
      title: '腾讯 Java后端 + AI Agent 应用开发 暑期实习一面',
      content: [
        '1. 拷打个人项目里的订单表分片策略为什么这么选？',
        '2. ConcurrentHashMap 在 JDK1.8 中怎么保证并发安全？答：CAS加synchronized锁头节点',
        '3. InnoDB 的 MVCC 底层依赖什么实现？',
        '4. RAG 检索增强中如何降低大模型幻觉？',
        '5. MCP 协议和传统 Function Calling 有什么区别？',
        '6. 手撕算法：反转链表 LeetCode 206',
        '7. 场景题：如何设计一个高并发限流器？',
      ].join('\n'),
    });

    expect(res.isValidInterview).toBe(true);
    expect(res.category).toBe('实习');
    expect(res.company).toBe('腾讯');
    expect(res.round).toBe('一面');
    expect([res.track, ...res.secondaryTracks]).toContain('Java后端');
    expect([res.track, ...res.secondaryTracks]).toContain('Agent开发');
    expect(res.projectQuestions.length).toBe(1);
    expect(res.algorithms.length).toBe(1);
    expect(res.scenarios.length).toBe(1);

    // Ensure inline answer was stripped cleanly
    const allBagu = res.baguSections.flatMap((s) => s.questions).join(' ');
    expect(allBagu).toContain('ConcurrentHashMap');
    expect(allBagu).not.toContain('CAS加synchronized');
  });

  it('extracts NowCoder URLs and messy Xiaohongshu app share text cleanly', () => {
    const ncUrl = extractNowcoderUrl('分享帖子 https://www.nowcoder.com/feed/main/detail/a1b2c3d4e5 看看');
    expect(ncUrl).toBe('https://www.nowcoder.com/feed/main/detail/a1b2c3d4e5');
    expect(extractNowcoderPostId(ncUrl!)).toBe('feed_a1b2c3d4e5');

    const shareText =
      '68 字节Java一面面经发布了一篇小红书笔记，快来看吧！ http://xhslink.com/a/K9xYz123 复制本条信息打开小红书';
    expect(extractXhsUrl(shareText)).toBe('http://xhslink.com/a/K9xYz123');

    const fullXhs = 'https://www.xiaohongshu.com/explore/67581234567890abcdef1234?xsec_token=abc';
    expect(extractXhsPostId(fullXhs)).toBe('xhs_67581234567890abcdef1234');
  });

  it('routes NowCoder momentData and contentData records to exact canonical URLs and normalizes company nicknames', () => {
    const feedRec = normalizeNowcoderSearchRecord({
      data: {
        contentType: 74,
        interviewExp: { message: '查看12道真题和解析' },
        subjectData: [{ content: '发面经攒人品' }],
        momentData: {
          uuid: '74770f9698074de8a4e806910d9ddcc0',
          title: '1208哔站数据平台部一面凉经',
          content: '热场八股：JAVA分层设计',
          createdAt: 1796830936000,
        },
      },
    });
    expect(feedRec?.url).toBe('https://www.nowcoder.com/feed/main/detail/74770f9698074de8a4e806910d9ddcc0');
    expect(feedRec?.publishTime).toBe(1796830936000);
    expect(feedRec?.hasInterviewExp).toBe(true);

    const discussRec = normalizeNowcoderSearchRecord({
      data: {
        contentType: 250,
        contentData: {
          id: '353156449809408000',
          entityType: 8,
          title: '广联达Java实习面经',
          content: '<p>1.说说IOC和AOP</p>',
          createTime: 1796280787000,
          recommendAd: false,
        },
      },
    });
    expect(discussRec?.url).toBe('https://www.nowcoder.com/discuss/353156449809408000');
    expect(discussRec?.title).toBe('广联达Java实习面经');

    expect(normalizeCompanyName('哔站')).toBe('哔哩哔哩');
    expect(normalizeCompanyName('B-up')).toBe('哔哩哔哩');
    expect(normalizeCompanyName('鹅厂')).toBe('腾讯');
    expect(normalizeCompanyName('广联达')).toBe('广联达');
    expect(inferCompanyFromText('1208哔站数据平台部一面凉经')).toBe('哔哩哔哩');
    expect(inferCompanyFromText('小红书 PE产品工程师 实习面经')).toBe('小红书');

    expect(normalizeXhsDateHint('编辑于 2026-12-08 浙江')).toBe('2026-12-08');
    expect(extractHashtagsFromText('字节一面面经 #字节跳动[话题]# #Java实习#')).toEqual([
      '字节跳动',
      'Java实习',
    ]);
  });

  it('rejects off-track roles, compilation/SEO posts, project-only posts, and avoids company false positives', () => {
    const offTrackTitles = [
      '商米 27届校招 运维工程师 一二面面经（已挂）',
      '腾讯WXG前端实习一面',
      '华勤技术 测试开发 一面凉经',
      '小红书 PE产品工程师 实习面经-广告业务平台',
      '华为OD Python面经｜机考＋技术面高频考点，建议收藏！',
      'Java后端与Agent开发50道高频面试题详解！（含完整答案）',
    ];
    for (const title of offTrackTitles) {
      const r = heuristicOrganize({
        platform: 'nowcoder',
        postId: 'off_' + title.slice(0, 6),
        url: 'https://www.nowcoder.com/discuss/1',
        title,
        content: '1. Redis 持久化 RDB 和 AOF 区别？\n2. MySQL MVCC 原理？\n3. RAG 召回怎么优化？',
      });
      expect(r.isValidInterview).toBe(false);
    }

    // AI全栈 & 通用后端开发 must PASS cleanly
    const aiFullstack = heuristicOrganize({
      platform: 'nowcoder',
      postId: 'ok_aifs',
      url: 'https://www.nowcoder.com/feed/main/detail/aifs',
      title: '汇川技术 AI 全栈实习（含转正）面经',
      content: '1. Redis 缓存穿透怎么解决？\n2. RAG 检索增强的切分策略和 Rerank 原理？\n3. SSE 流式输出并发连接怎么保活？',
    });
    expect(aiFullstack.isValidInterview).toBe(true);
    expect([aiFullstack.track, ...aiFullstack.secondaryTracks]).toContain('Agent开发');

    const generalBackend = heuristicOrganize({
      platform: 'nowcoder',
      postId: 'ok_be',
      url: 'https://www.nowcoder.com/feed/main/detail/be',
      title: '1207世纪鲲鹏后端一面凉经',
      content: '1. MySQL 索引为什么用 B+ 树？\n2. TCP 四次挥手 TIME_WAIT 的作用？\n3. 手撕：LRU 缓存',
    });
    expect(generalBackend.isValidInterview).toBe(true);
    expect(generalBackend.track).toBe('Java后端');

    // Project-only interview with 0 general bagu/coding questions must be rejected
    const projectOnly = sanitizeStructuredInterview(
      {
        isValidInterview: true,
        category: '秋招',
        track: 'Java后端',
        company: '中移在线',
        baguSections: [],
        algorithms: [],
        scenarios: [],
        projectQuestions: ['介绍你实习项目里的订单表设计', '为什么你项目里用了定时任务'],
      },
      '2026-12-10'
    );
    expect(projectOnly.isValidInterview).toBe(false);
    expect(projectOnly.rejectReason).toContain('个人项目');

    // No false-positive company hits on Java NIO / JD / 理想情况 / 联想到
    expect(inferCompanyFromText('1. Java NIO 和 epoll 多路复用原理？')).toBe('未知公司');
    expect(inferCompanyFromText('反问：JD 上写的数据中台是什么意思？')).toBe('未知公司');
    expect(inferCompanyFromText('理想情况下缓存命中率应该很高，由此联想到热点 Key')).toBe('未知公司');

    // Code-level enforcement of Skill qualityCheck + mega-dump (>35 bagu) rejection
    const rejectedByQc = sanitizeStructuredInterview(
      {
        qualityCheck: {
          isFirstHandInterview: false,
          targetRoleMatch: 'agent_engineering',
          detectedRole: 'Agent开发',
          reason: '单知识点科普解析文',
        },
        isValidInterview: true,
        category: '秋招',
        track: 'Agent开发',
        company: '美团',
        baguSections: [{ domain: 'Tool Use与MCP协议', questions: ['MCP是什么？', 'MCP和Tool Calling区别？'] }],
        algorithms: [],
        scenarios: [],
        projectQuestions: [],
      },
      '2026-12-10'
    );
    expect(rejectedByQc.isValidInterview).toBe(false);

    const megaDump = sanitizeStructuredInterview(
      {
        isValidInterview: true,
        category: '秋招',
        track: 'Java后端',
        company: '未知公司',
        baguSections: [
          {
            domain: 'Java基础与集合',
            questions: Array.from({ length: 20 }, (_, i) => `Java八股问题 ${i + 1}`),
          },
          {
            domain: 'MySQL与数据库',
            questions: Array.from({ length: 20 }, (_, i) => `MySQL八股问题 ${i + 1}`),
          },
        ],
        algorithms: [],
        scenarios: [],
        projectQuestions: [],
      },
      '2026-12-10'
    );
    expect(megaDump.isValidInterview).toBe(false);
    expect(megaDump.rejectReason).toContain('题库汇总');
  });

  it('parses batch triage decisions safely and chunks posts by count and char budget', () => {
    const candidates = [
      { key: 'nc:1', platform: 'nowcoder' as const, title: '字节Java一面' },
      { key: 'nc:2', platform: 'nowcoder' as const, title: '商米运维一面' },
      { key: 'xhs:3', platform: 'xiaohongshu' as const, title: '阿里Agent面经' },
    ];
    const map = parseBatchTriageResponse(
      JSON.stringify({
        decisions: [
          { key: 'nc:1', keep: true, reason: '目标岗位一手面经' },
          { key: 'nc:2', keep: false, reason: '非目标运维岗' },
        ],
      }),
      candidates
    );
    expect(map.get('nc:1')?.keep).toBe(true);
    expect(map.get('nc:2')?.keep).toBe(false);
    // Omitted candidate defaults to keep:true so valid XHS notes are never silently dropped
    expect(map.get('xhs:3')?.keep).toBe(true);

    const posts = Array.from({ length: 7 }, (_, i) => ({
      platform: 'nowcoder' as const,
      postId: `p${i}`,
      url: '',
      title: `面经 ${i}`,
      content: 'A'.repeat(2400),
    }));
    const chunks = chunkPostsForBatchExtraction(posts, 5, 6000);
    expect(chunks.length).toBe(4); // 2 + 2 + 2 + 1 under 6000 char budget
    expect(chunks.flat().length).toBe(7);
  });
});
