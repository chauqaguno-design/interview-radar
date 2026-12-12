import type {
  AppSettings,
  BaguSection,
  ModelConfig,
  OrganizerMode,
  RawPostInput,
  StructuredInterview,
  TrackDirection,
} from '../../shared/types';
import {
  inferCompanyFromText,
  normalizeCategory,
  normalizeCompanyName,
  normalizeTrack,
} from '../../shared/taxonomy';
import {
  BATCH_TRIAGE_SYSTEM_PROMPT,
  buildBatchExtractionPrompt,
  buildBatchTriagePrompt,
  buildUserExtractionPrompt,
  INTERVIEW_ORGANIZER_SYSTEM_PROMPT,
  VISION_TRANSCRIBE_PROMPT,
} from './prompts';
import { callAgyCli, resolveAgyExecutable } from './agyCli';

export interface OrganizeResult {
  structured: StructuredInterview;
  mode: OrganizerMode;
  usedVision: boolean;
}

function normalizeEndpoint(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (trimmed.endsWith('/chat/completions')) return trimmed;
  return `${trimmed}/chat/completions`;
}

export function extractJsonFromText(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error('模型返回内容中未找到有效 JSON 对象');
  }
  return JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) as Record<string, unknown>;
}

function cleanStringArray(input: unknown, maxItems = 50): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of input) {
    const s = String(item ?? '').trim().replace(/^[-•*\d.、)\s]+/, '').trim();
    if (!s || s.length < 2) continue;
    const key = s.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function sanitizeStructuredInterview(
  rawObj: Record<string, unknown>,
  fallbackDate: string
): StructuredInterview {
  let isValid = Boolean(rawObj.isValidInterview);
  let forcedRejectReason = '';

  // Code-level enforcement of Skill's qualityCheck self-verification rubric
  const qc =
    rawObj.qualityCheck && typeof rawObj.qualityCheck === 'object'
      ? (rawObj.qualityCheck as Record<string, unknown>)
      : null;
  if (qc) {
    if (qc.isFirstHandInterview === false) {
      isValid = false;
      forcedRejectReason = String(qc.reason || '非一手真实面经（题库合集/科普软文）');
    } else if (String(qc.targetRoleMatch || '') === 'other_rejected') {
      isValid = false;
      const roleHint = qc.detectedRole ? `（${String(qc.detectedRole)}）` : '';
      forcedRejectReason = String(qc.reason || `非目标岗位${roleHint}，仅收录 Java后端 / Agent开发岗`);
    }
  }

  const baguSections: BaguSection[] = [];

  if (Array.isArray(rawObj.baguSections)) {
    for (const sec of rawObj.baguSections) {
      if (!sec || typeof sec !== 'object') continue;
      const rec = sec as Record<string, unknown>;
      const domain = String(rec.domain || '其他通用技术').trim() || '其他通用技术';
      const questions = cleanStringArray(rec.questions, 30);
      if (questions.length > 0) {
        baguSections.push({ domain, questions });
      }
    }
  }

  const algorithms = cleanStringArray(rawObj.algorithms, 20);
  const scenarios = cleanStringArray(rawObj.scenarios, 20);
  const projectQuestions = cleanStringArray(rawObj.projectQuestions, 30);
  const notes = cleanStringArray(rawObj.notes, 4);
  const tags = cleanStringArray(rawObj.tags, 10);

  const baguCount = baguSections.reduce((sum, s) => sum + s.questions.length, 0);
  const generalQuestions = baguCount + algorithms.length + scenarios.length;

  // Reject mega-dump compilations (>35 bagu in a single post) and low-value posts (<2 general questions)
  if (isValid && baguCount > 35) {
    isValid = false;
    forcedRejectReason = `单篇包含 ${baguCount} 道八股题，疑似题库汇总/机构拼盘而非单场一手面经`;
  } else if (isValid && generalQuestions < 2) {
    isValid = false;
    forcedRejectReason =
      projectQuestions.length > 0
        ? '仅含原作者个人项目拷打，通用八股与手撕题不足 2 题'
        : '提取到的有效通用面试题不足 2 题';
  }

  const track = normalizeTrack(String(rawObj.track || ''));
  const secondaryTracks = Array.isArray(rawObj.secondaryTracks)
    ? (rawObj.secondaryTracks
        .map((t) => normalizeTrack(String(t)))
        .filter((t) => t !== '待分类' && t !== track) as TrackDirection[])
    : [];

  const publishDateRaw = String(rawObj.publishDate || '').trim();
  const publishDate = /^\d{4}-\d{2}-\d{2}$/.test(publishDateRaw) ? publishDateRaw : fallbackDate;

  return {
    isValidInterview: isValid,
    rejectReason: !isValid
      ? forcedRejectReason ||
        String(rawObj.rejectReason || '非有效面经（非目标岗位/非一手面经/水贴）')
      : undefined,
    category: normalizeCategory(String(rawObj.category || '')),
    track,
    secondaryTracks: Array.from(new Set(secondaryTracks)),
    company: normalizeCompanyName(String(rawObj.company || '')),
    department: String(rawObj.department || '').trim(),
    role: String(rawObj.role || (track === 'Agent开发' ? 'AI Agent开发工程师' : 'Java后端开发')).trim(),
    round: String(rawObj.round || '面经').trim() || '面经',
    publishDate,
    tags,
    baguSections,
    algorithms,
    scenarios,
    projectQuestions,
    notes,
  };
}

async function callOpenAICompatible(params: {
  config: ModelConfig;
  messages: Array<{
    role: 'system' | 'user';
    content: string | Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }>;
  }>;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
}): Promise<string> {
  const endpoint = normalizeEndpoint(params.config.baseUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs ?? 60_000);

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.config.apiKey.trim()}`,
      },
      body: JSON.stringify({
        model: params.config.model.trim(),
        temperature: params.temperature ?? 0.1,
        max_tokens: params.maxTokens ?? 2600,
        messages: params.messages,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`模型 API 请求失败 (${res.status}): ${errText.slice(0, 240)}`);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    if (!content || typeof content !== 'string') {
      throw new Error('模型返回格式异常：缺少 choices[0].message.content');
    }
    return content;
  } finally {
    clearTimeout(timer);
  }
}

export async function testModelConnection(config: ModelConfig): Promise<{ ok: boolean; message: string }> {
  if (!config.baseUrl.trim() || !config.apiKey.trim() || !config.model.trim()) {
    return { ok: false, message: '请先填写 Base URL、API Key 和模型名称' };
  }
  try {
    const reply = await callOpenAICompatible({
      config,
      messages: [
        { role: 'user', content: '请只回复 OK' },
      ],
      maxTokens: 16,
      timeoutMs: 20_000,
    });
    return { ok: true, message: `连接成功（返回：${reply.trim().slice(0, 32)}）` };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}

// ---------- Heuristic Fallback (No API Key / Offline Test) ----------

const DOMAIN_RULES: Array<{ domain: string; regex: RegExp; tag: string; isAgentDev?: boolean }> = [
  { domain: 'RAG工程落地（切分/检索/重排）', regex: /rag|向量库|向量数据库|embedding|召回|重排|rerank|chunk|切分|知识库|bm25|milvus|faiss|es混合检索/i, tag: 'RAG', isAgentDev: true },
  { domain: 'Agent核心架构与编排', regex: /agent|react|plan-and-execute|reflection|reflexion|multi-agent|多智能体|langgraph|langchain|workflow|工作流|dify|coze|编排|智能体/i, tag: 'Agent架构', isAgentDev: true },
  { domain: 'Tool Use与MCP协议', regex: /mcp|function\s*call|tool\s*use|tool\s*call|工具调用|json\s*schema|skill/i, tag: 'MCP', isAgentDev: true },
  { domain: 'Memory与上下文工程', regex: /memory|记忆|上下文|context\s*window|长上下文|摘要压缩|会话管理/i, tag: 'Memory', isAgentDev: true },
  { domain: 'Prompt工程与结构化输出', regex: /prompt|提示词|few-shot|cot|思维链|结构化输出|json输出|幻觉抑制|防注入/i, tag: 'Prompt工程', isAgentDev: true },
  { domain: 'Agent工程化与稳定性评测', regex: /eval|评测|ttft|流式|sse|spring\s*ai|langchain4j|token成本|降级重试|网关路由|可观测/i, tag: 'Agent工程', isAgentDev: true },
  { domain: 'JUC并发编程', regex: /juc|threadlocal|线程池|synchronized|reentrantlock|aqs|cas|volatile|concurrenthashmap|并发|死锁|锁升级/i, tag: 'JUC' },
  { domain: 'JVM虚拟机', regex: /jvm|gc|垃圾回收|g1|cms|zgc|类加载|双亲委派|内存模型|jmm|oom|堆|元空间/i, tag: 'JVM' },
  { domain: 'Java基础与集合', regex: /hashmap|arraylist|linkedlist|集合|泛型|反射|动态代理|equals|hashcode|string|java|io|nio/i, tag: 'Java基础' },
  { domain: 'MySQL与数据库', regex: /mysql|innodb|b\+树|索引|回表|mvcc|事务|隔离级别|幻读|undo|redo|binlog|分库分表|慢查询|explain|sql优化/i, tag: 'MySQL' },
  { domain: 'Redis与缓存', regex: /redis|缓存|穿透|击穿|雪崩|rdb|aof|跳表|持久化|分布式锁|redisson|集群|哨兵|淘汰策略|lru/i, tag: 'Redis' },
  { domain: 'Spring与微服务', regex: /spring|ioc|aop|bean|循环依赖|springboot|自动装配|mybatis|rpc|dubbo|nacos|微服务|限流|熔断|降级/i, tag: 'Spring' },
  { domain: '消息队列与中间件', regex: /kafka|rabbitmq|rocketmq|mq|消息队列|积压|顺序消费|幂等|死信/i, tag: 'MQ' },
  { domain: '计算机网络', regex: /tcp|udp|http|https|tls|三次握手|四次挥手|time_wait|拥塞控制|粘包|dns|epoll|select|websocket/i, tag: '计网' },
  { domain: '操作系统与Linux', regex: /进程|线程|协程|虚拟内存|页表|零拷贝|内核态|用户态|linux|调度|io多路复用/i, tag: '操作系统' },
  { domain: '分布式与高并发基础', regex: /分布式|cap|base|raft|paxos|一致性哈希|分布式事务|seata|tcc|雪花算法/i, tag: '分布式' },
];

const SPAM_PATTERNS = /卖课|辅导班|训练营|私信领取|加微信|有偿|保过|内推码|求捞|许愿oc|接好运|还愿|有没有人一起|含完整答案|建议收藏|高频考点汇总|高频面试题详解|高频题总结|提炼出\d+道|过滤了上百套/i;
const OFF_TRACK_ROLE_PATTERNS = /运维工程师|测试开发|测开|客户端开发|游戏客户端|安卓开发|ios开发|数据开发|离线数仓|嵌入式软件|车载嵌入式|网安|信安|网络安全|产品经理|pe产品工程师|华为od/i;
const PURE_FRONTEND_TITLE = /(?:前端开发|前端实习|web前端|前端一面|前端二面)/i;
const AI_OR_BACKEND_TITLE = /(?:ai全栈|ai\s*全栈|agent|大模型应用|后端|服务端|java)/i;
const PURE_ALGO_ROLE_PATTERNS = /大模型算法岗|nlp算法岗|评测算法岗|算法研究员|预训练|rlhf|grpo|dpo|ppo|sft微调|lora原理|qlora|手写attention|手撕attention|手写transformer|rope位置编码|deepspeed|megatron|zero优化|kv\s*cache显存推导|cuda算子|flash\s*attention推导/gi;
const PROJECT_PATTERNS = /项目|实习经历|简历|毕设|你的系统|你们系统|你做的|负责的模块|项目中|上线后|实习期间|拷打项目|深挖项目/i;
const ALGO_PATTERNS = /手撕|算法题|leetcode|力扣|链表|二叉树|动态规划|dp|滑动窗口|回溯|dfs|bfs|快排|堆排序|lru缓存|sql题|手写伪代码|手写/i;
const SCENARIO_PATTERNS = /场景题|系统设计|如何设计|怎么设计|设计一个|高并发|秒杀|抢红包|短链|排行榜|限流器/i;

export function heuristicOrganize(raw: RawPostInput): StructuredInterview {
  const combinedText = `${raw.title}\n${raw.content}`.trim();
  const fallbackDate = raw.publishDate && /^\d{4}-\d{2}-\d{2}$/.test(raw.publishDate)
    ? raw.publishDate
    : new Date().toISOString().slice(0, 10);

  if (combinedText.length < 30) {
    const hasImages = Boolean(raw.imageDataUrls && raw.imageDataUrls.length > 0);
    return {
      isValidInterview: false,
      rejectReason: hasImages
        ? '该笔记主要为长图截图面经，请在「偏好设置」启用 Antigravity CLI 或视觉模型以识图提取'
        : '正文过短，不含实质面试问题',
      category: '待分类',
      track: '待分类',
      secondaryTracks: [],
      company: '未知公司',
      department: '',
      role: '未知岗位',
      round: '面经',
      publishDate: fallbackDate,
      tags: [],
      baguSections: [],
      algorithms: [],
      scenarios: [],
      projectQuestions: [],
      notes: [],
    };
  }

  const lines = raw.content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 4);

  const sectionMap = new Map<string, string[]>();
  const algorithms: string[] = [];
  const scenarios: string[] = [];
  const projectQuestions: string[] = [];
  const tagSet = new Set<string>();
  let javaScore = 0;
  let agentScore = 0;

  for (const line of lines) {
    // Strip any inline answer part like "答：xxx"
    const cleaned = line
      .replace(/^(?:\d+[.、)）]|[-•*]|Q\d*[:：]?)\s*/i, '')
      .replace(/(?:参考答案|答案|答)[:：][\s\S]*$/i, '')
      .trim();

    if (cleaned.length < 5) continue;
    if (/^(总结|感受|反问|后续|祝大家|求过|许愿)/.test(cleaned)) continue;

    // Check if it looks like a question or interview topic
    const looksLikeQuestion =
      /[？?]$/.test(cleaned) ||
      /^(问|聊|讲|说|介绍|手撕|算法|场景|如何|怎么|为什么|区别|原理|实现|设计)/.test(cleaned) ||
      DOMAIN_RULES.some((r) => r.regex.test(cleaned)) ||
      PROJECT_PATTERNS.test(cleaned) ||
      ALGO_PATTERNS.test(cleaned);

    if (!looksLikeQuestion) continue;

    if (PROJECT_PATTERNS.test(cleaned) && !SCENARIO_PATTERNS.test(cleaned)) {
      projectQuestions.push(cleaned);
      continue;
    }

    if (ALGO_PATTERNS.test(cleaned)) {
      algorithms.push(cleaned);
      tagSet.add('算法手撕');
      continue;
    }

    if (SCENARIO_PATTERNS.test(cleaned)) {
      scenarios.push(cleaned);
      tagSet.add('场景设计');
      continue;
    }

    let matchedDomain = '其他通用技术';
    for (const rule of DOMAIN_RULES) {
      if (rule.regex.test(cleaned)) {
        matchedDomain = rule.domain;
        tagSet.add(rule.tag);
        if (rule.isAgentDev) {
          agentScore += 1;
        } else {
          javaScore += 1;
        }
        break;
      }
    }

    const bucket = sectionMap.get(matchedDomain) || [];
    if (!bucket.includes(cleaned)) {
      bucket.push(cleaned);
      sectionMap.set(matchedDomain, bucket);
    }
  }

  const generalQuestions =
    Array.from(sectionMap.values()).reduce((s, arr) => s + arr.length, 0) +
    algorithms.length +
    scenarios.length;

  // Reject non-target roles (allow Java后端 / 通用后端 / Agent开发 / AI全栈)
  if (
    OFF_TRACK_ROLE_PATTERNS.test(raw.title) ||
    (PURE_FRONTEND_TITLE.test(raw.title) && !AI_OR_BACKEND_TITLE.test(raw.title))
  ) {
    return {
      isValidInterview: false,
      rejectReason: '非目标岗位（仅收录 Java/通用后端、Agent开发、AI全栈岗）',
      category: '待分类',
      track: '待分类',
      secondaryTracks: [],
      company: '未知公司',
      department: '',
      role: '非目标岗位',
      round: '面经',
      publishDate: fallbackDate,
      tags: [],
      baguSections: [],
      algorithms: [],
      scenarios: [],
      projectQuestions: [],
      notes: [],
    };
  }

  if (SPAM_PATTERNS.test(raw.title)) {
    return {
      isValidInterview: false,
      rejectReason: '非一手真实面经（水贴/题库合集/引流软文）',
      category: '待分类',
      track: '待分类',
      secondaryTracks: [],
      company: '未知公司',
      department: '',
      role: '未知岗位',
      round: '面经',
      publishDate: fallbackDate,
      tags: [],
      baguSections: [],
      algorithms: [],
      scenarios: [],
      projectQuestions: [],
      notes: [],
    };
  }

  if (generalQuestions === 0 || (SPAM_PATTERNS.test(combinedText) && generalQuestions < 2)) {
    return {
      isValidInterview: false,
      rejectReason: SPAM_PATTERNS.test(combinedText)
        ? '识别为水贴/广告/题库合集'
        : projectQuestions.length > 0
          ? '仅包含原作者个人项目拷打，无通用八股或手撕题'
          : '未识别出具体面试问题',
      category: '待分类',
      track: '待分类',
      secondaryTracks: [],
      company: '未知公司',
      department: '',
      role: '未知岗位',
      round: '面经',
      publishDate: fallbackDate,
      tags: [],
      baguSections: [],
      algorithms: [],
      scenarios: [],
      projectQuestions: [],
      notes: [],
    };
  }

  // Reject pure LLM/NLP algorithm-researcher track posts (not Agent engineering dev roles)
  const algoRoleHits = combinedText.match(PURE_ALGO_ROLE_PATTERNS) || [];
  if (algoRoleHits.length >= 2 && javaScore === 0 && agentScore <= 1) {
    return {
      isValidInterview: false,
      rejectReason: '纯大模型算法岗面经（非Agent工程开发岗）',
      category: '待分类',
      track: '待分类',
      secondaryTracks: [],
      company: '未知公司',
      department: '',
      role: '大模型算法',
      round: '面经',
      publishDate: fallbackDate,
      tags: [],
      baguSections: [],
      algorithms: [],
      scenarios: [],
      projectQuestions: [],
      notes: [],
    };
  }

  // Infer category
  const category = normalizeCategory(`${raw.title} ${raw.matchedKeyword || ''} ${raw.content.slice(0, 120)}`);

  // Infer company (prefer official platform company hints, then title + topic tags + body aliases)
  let company = '未知公司';
  if (raw.companyHints && raw.companyHints.length > 0) {
    company = normalizeCompanyName(raw.companyHints[0]);
  }
  if (company === '未知公司') {
    company = inferCompanyFromText(
      `${raw.title} ${(raw.topicTags || []).join(' ')} ${raw.content.slice(0, 600)}`
    );
  }

  // Infer round
  const roundMatch = combinedText.match(/(一面|二面|三面|四面|终面|HR面|主管面|总监面|技术面|综合面)/i);
  const round = roundMatch ? roundMatch[1] : '面经';

  // Infer track & secondary track
  const titleHint = `${raw.title} ${raw.matchedKeyword || ''}`;
  if (/agent|大模型应用|rag|智能体|ai应用|ai全栈|ai\s*全栈|spring\s*ai|langgraph|langchain/i.test(titleHint)) agentScore += 2;
  if (/java|后端|服务端|全栈|spring(?!\s*ai)/i.test(titleHint)) javaScore += 2;

  let track: TrackDirection = '待分类';
  const secondaryTracks: TrackDirection[] = [];
  if (agentScore > 0 && javaScore > 0) {
    if (agentScore >= javaScore) {
      track = 'Agent开发';
      secondaryTracks.push('Java后端');
    } else {
      track = 'Java后端';
      secondaryTracks.push('Agent开发');
    }
  } else if (agentScore > 0) {
    track = 'Agent开发';
  } else if (javaScore > 0) {
    track = 'Java后端';
  }

  const baguSections: BaguSection[] = Array.from(sectionMap.entries()).map(([domain, questions]) => ({
    domain,
    questions,
  }));

  return {
    isValidInterview: true,
    category,
    track,
    secondaryTracks,
    company,
    department: '',
    role: track === 'Agent开发' ? 'AI Agent开发工程师' : track === 'Java后端' ? 'Java后端开发' : '研发工程师',
    round,
    publishDate: fallbackDate,
    tags: Array.from(tagSet).slice(0, 8),
    baguSections,
    algorithms,
    scenarios,
    projectQuestions,
    notes: ['当前由本地规则引擎整理；在“偏好设置”填写大模型 API Key 后可开启高精度 AI 拆分与识图。'],
  };
}

export async function organizeRawPost(
  raw: RawPostInput,
  settings: AppSettings
): Promise<OrganizeResult> {
  const fallbackDate =
    raw.publishDate && /^\d{4}-\d{2}-\d{2}$/.test(raw.publishDate)
      ? raw.publishDate
      : new Date().toISOString().slice(0, 10);

  const platformLabel =
    raw.platform === 'nowcoder' ? '牛客网' : raw.platform === 'xiaohongshu' ? '小红书' : '手动录入';
  const images = (raw.imageDataUrls || []).slice(0, 6);

  // Path A: Local Antigravity CLI (zero API key required, supports text + image screenshots)
  if (settings.aiEngine === 'agy-cli' && resolveAgyExecutable(settings.agyCli.executablePath)) {
    const userPrompt = buildUserExtractionPrompt({
      platform: platformLabel,
      title: raw.title,
      content: raw.content,
      publishDate: fallbackDate,
      matchedKeyword: raw.matchedKeyword,
      companyHints: raw.companyHints,
      topicTags: raw.topicTags,
    });

    const { response, usedVision } = await callAgyCli({
      config: settings.agyCli,
      systemPrompt: INTERVIEW_ORGANIZER_SYSTEM_PROMPT,
      userContent: userPrompt,
      imageDataUrls: images,
      timeoutMs: images.length > 0 ? 150_000 : 120_000,
    });

    const parsedObj = extractJsonFromText(response);
    const structured = sanitizeStructuredInterview(parsedObj, fallbackDate);
    if (structured.company === '未知公司') {
      const fallbackComp =
        (raw.companyHints && raw.companyHints.length > 0
          ? normalizeCompanyName(raw.companyHints[0])
          : '未知公司') !== '未知公司'
          ? normalizeCompanyName(raw.companyHints![0])
          : inferCompanyFromText(`${raw.title} ${(raw.topicTags || []).join(' ')}`);
      if (fallbackComp !== '未知公司') structured.company = fallbackComp;
    }

    return {
      structured,
      mode: 'agy-cli',
      usedVision,
    };
  }

  // Path B: OpenAI-compatible HTTP API
  const hasTextKey = Boolean(
    settings.textModel.apiKey.trim() &&
      settings.textModel.baseUrl.trim() &&
      settings.textModel.model.trim()
  );

  if (!hasTextKey) {
    return {
      structured: heuristicOrganize(raw),
      mode: 'heuristic',
      usedVision: false,
    };
  }

  // Step 1: Optional Vision OCR for Xiaohongshu image-based notes
  let ocrSupplement = '';
  let usedVision = false;

  if (images.length > 0 && settings.visionModel.enabled) {
    const visionConfig: ModelConfig = settings.visionModel.reuseTextConfig
      ? {
          ...settings.textModel,
          model: settings.visionModel.model.trim() || settings.textModel.model,
        }
      : {
          providerPreset: settings.visionModel.providerPreset,
          baseUrl: settings.visionModel.baseUrl,
          apiKey: settings.visionModel.apiKey,
          model: settings.visionModel.model,
        };

    if (visionConfig.apiKey.trim() && visionConfig.baseUrl.trim() && visionConfig.model.trim()) {
      try {
        ocrSupplement = await callOpenAICompatible({
          config: visionConfig,
          messages: [
            { role: 'system', content: VISION_TRANSCRIBE_PROMPT },
            {
              role: 'user',
              content: [
                { type: 'text', text: `请转录以下 ${images.length} 张面经图片中的所有文字和面试题目：` },
                ...images.map((url) => ({ type: 'image_url' as const, image_url: { url } })),
              ],
            },
          ],
          temperature: 0.05,
          maxTokens: 2500,
          timeoutMs: 90_000,
        });
        usedVision = true;
      } catch (err) {
        // Don't abort text organization if vision fails; record note cleanly
        ocrSupplement = '';
        console.warn('[organizer] Vision transcription failed:', err);
      }
    }
  }

  // Step 2: Structured JSON organization with text model
  const userPrompt = buildUserExtractionPrompt({
    platform: raw.platform === 'nowcoder' ? '牛客网' : raw.platform === 'xiaohongshu' ? '小红书' : '手动录入',
    title: raw.title,
    content: raw.content,
    publishDate: fallbackDate,
    matchedKeyword: raw.matchedKeyword,
    companyHints: raw.companyHints,
    topicTags: raw.topicTags,
    ocrSupplement,
  });

  const rawCompletion = await callOpenAICompatible({
    config: settings.textModel,
    messages: [
      { role: 'system', content: INTERVIEW_ORGANIZER_SYSTEM_PROMPT },
      { role: 'user', content: userPrompt },
    ],
    temperature: 0.1,
    maxTokens: 2800,
    timeoutMs: 75_000,
  });

  const parsedObj = extractJsonFromText(rawCompletion);
  const structured = sanitizeStructuredInterview(parsedObj, fallbackDate);
  if (structured.company === '未知公司') {
    const fallbackComp =
      (raw.companyHints && raw.companyHints.length > 0
        ? normalizeCompanyName(raw.companyHints[0])
        : '未知公司') !== '未知公司'
        ? normalizeCompanyName(raw.companyHints![0])
        : inferCompanyFromText(`${raw.title} ${(raw.topicTags || []).join(' ')}`);
    if (fallbackComp !== '未知公司') structured.company = fallbackComp;
  }

  return {
    structured,
    mode: 'llm',
    usedVision,
  };
}

// ---------- Stage A: Fast Batch Pre-Fetch Triage (10-15 candidates per call) ----------

export interface TriageCandidateInput {
  key: string;
  platform: 'nowcoder' | 'xiaohongshu';
  title: string;
  snippet?: string;
  topicTags?: string[];
  publishDate?: string;
}

export interface TriageDecision {
  key: string;
  keep: boolean;
  reason: string;
}

export function parseBatchTriageResponse(
  rawText: string,
  candidates: TriageCandidateInput[]
): Map<string, TriageDecision> {
  const map = new Map<string, TriageDecision>();
  const parsed = extractJsonFromText(rawText);
  const arr = Array.isArray(parsed.decisions)
    ? parsed.decisions
    : Array.isArray(parsed.results)
      ? parsed.results
      : [];

  for (const item of arr) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const key = String(rec.key || '').trim();
    if (!key) continue;
    map.set(key, {
      key,
      keep: rec.keep !== false,
      reason: String(rec.reason || '').trim(),
    });
  }

  // Default to keep:true for any candidate omitted by model so we never silently drop valid notes
  for (const c of candidates) {
    if (!map.has(c.key)) {
      map.set(c.key, { key: c.key, keep: true, reason: '默认保留待详情核验' });
    }
  }
  return map;
}

function heuristicTriage(candidates: TriageCandidateInput[]): Map<string, TriageDecision> {
  const map = new Map<string, TriageDecision>();
  for (const c of candidates) {
    const title = c.title || '';
    if (
      OFF_TRACK_ROLE_PATTERNS.test(title) ||
      (PURE_FRONTEND_TITLE.test(title) && !AI_OR_BACKEND_TITLE.test(title))
    ) {
      map.set(c.key, { key: c.key, keep: false, reason: '非目标岗位' });
    } else if (SPAM_PATTERNS.test(title)) {
      map.set(c.key, { key: c.key, keep: false, reason: '非一手面经/题库合集' });
    } else {
      map.set(c.key, { key: c.key, keep: true, reason: '初筛通过' });
    }
  }
  return map;
}

export async function batchTriageCandidates(
  candidates: TriageCandidateInput[],
  settings: AppSettings,
  chunkSize = 15
): Promise<Map<string, TriageDecision>> {
  const allDecisions = new Map<string, TriageDecision>();
  if (candidates.length === 0) return allDecisions;

  const useAgy =
    settings.aiEngine === 'agy-cli' && Boolean(resolveAgyExecutable(settings.agyCli.executablePath));
  const useOpenAI =
    !useAgy &&
    Boolean(
      settings.textModel.apiKey.trim() &&
        settings.textModel.baseUrl.trim() &&
        settings.textModel.model.trim()
    );

  if (!useAgy && !useOpenAI) {
    return heuristicTriage(candidates);
  }

  for (let i = 0; i < candidates.length; i += chunkSize) {
    const chunk = candidates.slice(i, i + chunkSize);
    const userPrompt = buildBatchTriagePrompt(
      chunk.map((c) => ({
        key: c.key,
        platform: c.platform === 'nowcoder' ? '牛客网' : '小红书',
        title: c.title,
        snippet: c.snippet,
        topicTags: c.topicTags,
        publishDate: c.publishDate,
      }))
    );

    try {
      let rawResponse: string;
      if (useAgy) {
        const res = await callAgyCli({
          config: { ...settings.agyCli, effort: 'low', enableVision: false },
          systemPrompt: BATCH_TRIAGE_SYSTEM_PROMPT,
          userContent: userPrompt,
          timeoutMs: 90_000,
        });
        rawResponse = res.response;
      } else {
        rawResponse = await callOpenAICompatible({
          config: settings.textModel,
          messages: [
            { role: 'system', content: BATCH_TRIAGE_SYSTEM_PROMPT },
            { role: 'user', content: userPrompt },
          ],
          temperature: 0.05,
          maxTokens: 1600,
          timeoutMs: 45_000,
        });
      }

      const parsedMap = parseBatchTriageResponse(rawResponse, chunk);
      for (const [k, v] of parsedMap.entries()) {
        allDecisions.set(k, v);
      }
    } catch (err) {
      console.warn('[organizer] Batch triage failed, falling back to heuristic:', err);
      const fallback = heuristicTriage(chunk);
      for (const [k, v] of fallback.entries()) {
        allDecisions.set(k, v);
      }
    }
  }

  return allDecisions;
}

// ---------- Stage B: Batch Structured Extraction (4-5 pure-text posts per call) ----------

export function chunkPostsForBatchExtraction(
  posts: RawPostInput[],
  maxBatchSize = 5,
  maxTotalChars = 9500
): RawPostInput[][] {
  const chunks: RawPostInput[][] = [];
  let current: RawPostInput[] = [];
  let currentChars = 0;

  for (const post of posts) {
    const len = (post.title?.length || 0) + (post.content?.length || 0) + 120;
    if (
      current.length > 0 &&
      (current.length >= maxBatchSize || currentChars + len > maxTotalChars)
    ) {
      chunks.push(current);
      current = [];
      currentChars = 0;
    }
    current.push(post);
    currentChars += len;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

function applyCompanyFallback(structured: StructuredInterview, raw: RawPostInput): void {
  if (structured.company !== '未知公司') return;
  const fromHint =
    raw.companyHints && raw.companyHints.length > 0
      ? normalizeCompanyName(raw.companyHints[0])
      : '未知公司';
  const fallbackComp =
    fromHint !== '未知公司'
      ? fromHint
      : inferCompanyFromText(`${raw.title} ${(raw.topicTags || []).join(' ')}`);
  if (fallbackComp !== '未知公司') {
    structured.company = fallbackComp;
  }
}

export async function organizeRawPostsBatch(
  posts: RawPostInput[],
  settings: AppSettings
): Promise<Map<string, OrganizeResult>> {
  const results = new Map<string, OrganizeResult>();
  if (posts.length === 0) return results;

  const useAgy =
    settings.aiEngine === 'agy-cli' && Boolean(resolveAgyExecutable(settings.agyCli.executablePath));
  const useOpenAI =
    !useAgy &&
    Boolean(
      settings.textModel.apiKey.trim() &&
        settings.textModel.baseUrl.trim() &&
        settings.textModel.model.trim()
    );

  // Heuristic mode or single post: direct organize
  if ((!useAgy && !useOpenAI) || posts.length === 1) {
    for (const post of posts) {
      const key = `${post.platform}:${post.postId}`;
      results.set(key, await organizeRawPost(post, settings));
    }
    return results;
  }

  // Separate vision posts (need image inspection) from pure-text posts (batchable!)
  const visionPosts = posts.filter((p) => p.imageDataUrls && p.imageDataUrls.length > 0);
  const textOnlyPosts = posts.filter((p) => !p.imageDataUrls || p.imageDataUrls.length === 0);

  // Process pure-text posts in smart char-bounded batches (up to 5 posts per LLM call)
  const textChunks = chunkPostsForBatchExtraction(textOnlyPosts, 5, 9500);
  for (const chunk of textChunks) {
    if (chunk.length === 1) {
      const p = chunk[0];
      results.set(`${p.platform}:${p.postId}`, await organizeRawPost(p, settings));
      continue;
    }

    const batchPayload = chunk.map((p) => ({
      postKey: `${p.platform}:${p.postId}`,
      platform: p.platform === 'nowcoder' ? '牛客网' : p.platform === 'xiaohongshu' ? '小红书' : '手动录入',
      title: p.title,
      content: p.content,
      publishDate:
        p.publishDate && /^\d{4}-\d{2}-\d{2}$/.test(p.publishDate)
          ? p.publishDate
          : new Date().toISOString().slice(0, 10),
      matchedKeyword: p.matchedKeyword,
      companyHints: p.companyHints,
      topicTags: p.topicTags,
    }));

    const batchPrompt = buildBatchExtractionPrompt(batchPayload);
    const byKey = new Map(chunk.map((p) => [`${p.platform}:${p.postId}`, p]));

    try {
      let rawResponse: string;
      const mode: OrganizerMode = useAgy ? 'agy-cli' : 'llm';

      if (useAgy) {
        const res = await callAgyCli({
          config: { ...settings.agyCli, enableVision: false },
          systemPrompt: INTERVIEW_ORGANIZER_SYSTEM_PROMPT,
          userContent: batchPrompt,
          timeoutMs: 160_000,
        });
        rawResponse = res.response;
      } else {
        rawResponse = await callOpenAICompatible({
          config: settings.textModel,
          messages: [
            { role: 'system', content: INTERVIEW_ORGANIZER_SYSTEM_PROMPT },
            { role: 'user', content: batchPrompt },
          ],
          temperature: 0.1,
          maxTokens: 6000,
          timeoutMs: 120_000,
        });
      }

      const parsed = extractJsonFromText(rawResponse);
      const arr = Array.isArray(parsed.results) ? parsed.results : [];

      for (const item of arr) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const postKey = String(rec.postKey || '').trim();
        const rawPost = byKey.get(postKey);
        if (!rawPost) continue;

        const fallbackDate =
          rawPost.publishDate && /^\d{4}-\d{2}-\d{2}$/.test(rawPost.publishDate)
            ? rawPost.publishDate
            : new Date().toISOString().slice(0, 10);
        const structured = sanitizeStructuredInterview(rec, fallbackDate);
        applyCompanyFallback(structured, rawPost);
        results.set(postKey, { structured, mode, usedVision: false });
      }
    } catch (err) {
      console.warn('[organizer] Batch extraction failed, falling back per-post:', err);
    }

    // Automatic single-post fallback for any post missed by batch output
    for (const p of chunk) {
      const key = `${p.platform}:${p.postId}`;
      if (!results.has(key)) {
        try {
          results.set(key, await organizeRawPost(p, settings));
        } catch (fallbackErr) {
          console.warn('[organizer] Single-post fallback failed for', key, fallbackErr);
        }
      }
    }
  }

  // Process image-bearing notes (multimodal vision)
  for (const vp of visionPosts) {
    const key = `${vp.platform}:${vp.postId}`;
    results.set(key, await organizeRawPost(vp, settings));
  }

  return results;
}
