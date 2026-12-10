import type { RecruitmentCategory, TrackDirection } from './types';

export const JAVA_DOMAINS = [
  'Java基础与集合',
  'JUC并发编程',
  'JVM虚拟机',
  'MySQL与数据库',
  'Redis与缓存',
  'Spring与微服务',
  '消息队列与中间件',
  '计算机网络',
  '操作系统与Linux',
  '分布式与高并发基础',
] as const;

export const AGENT_DEV_DOMAINS = [
  'Prompt工程与结构化输出',
  'RAG工程落地（切分/检索/重排）',
  'Agent核心架构与编排',
  'Tool Use与MCP协议',
  'Memory与上下文工程',
  'Agent工程化与稳定性评测',
] as const;

export const COMMON_DOMAINS = ['其他通用技术'] as const;

export const ALL_DOMAINS = [...JAVA_DOMAINS, ...AGENT_DEV_DOMAINS, ...COMMON_DOMAINS] as const;

// Careful regexes: avoid false positives like "Java NIO" -> 蔚来, "JD" -> 京东, "理想情况" -> 理想汽车, "联想到" -> 联想
export const COMPANY_ALIASES: Array<{ canonical: string; aliases: RegExp }> = [
  { canonical: '字节跳动', aliases: /字节跳动|字节|抖音|飞书|火山引擎|剪映|\btiktok\b|懂车帝|番茄小说/i },
  { canonical: '腾讯', aliases: /腾讯|鹅厂|微信事业群|\bwxg\b|\bpcg\b|\bteg\b|\bcsig\b|\bieg\b|\bcdg\b|腾讯音乐|\btme\b/i },
  { canonical: '阿里巴巴', aliases: /阿里巴巴|阿里|淘天|阿里云|通义|钉钉|高德|夸克|饿了么|菜鸟|盒马|飞猪|优酷|平头哥/i },
  { canonical: '蚂蚁集团', aliases: /蚂蚁集团|蚂蚁金服|蚂蚁校招|蚂蚁实习|蚂蚁一面|蚂蚁二面|支付宝|网商银行|oceanbase/i },
  { canonical: '哔哩哔哩', aliases: /哔哩哔哩|哔站|b站|b-up|阿b|\bbilibili\b/i },
  { canonical: '小红书', aliases: /小红书|小红薯|薯厂|\bxhs\b/i },
  { canonical: '美团', aliases: /美团|团子|大众点评/i },
  { canonical: '拼多多', aliases: /拼多多|\bpdd\b|拼夕夕|\btemu\b/i },
  { canonical: '京东', aliases: /京东|狗东|东子|京东科技|京东物流|京东零售/i },
  { canonical: '华为', aliases: /华为|菊厂|华子|海思|华为云/i },
  { canonical: '百度', aliases: /百度|度厂|度子|文心一言|萝卜快跑/i },
  { canonical: '快手', aliases: /快手|磁力引擎/i },
  { canonical: '网易', aliases: /网易|猪厂|网易雷火|网易互娱|网易有道|网易云音乐/i },
  { canonical: '米哈游', aliases: /米哈游|\bmhy\b|\bmihoyo\b/i },
  { canonical: '小米', aliases: /小米|米厂|小米汽车/i },
  { canonical: '滴滴', aliases: /滴滴|橘厂/i },
  { canonical: '携程', aliases: /携程|去哪儿/i },
  { canonical: '得物', aliases: /得物/i },
  { canonical: '用友', aliases: /用友/i },
  { canonical: '广联达', aliases: /广联达/i },
  { canonical: '美亚柏科', aliases: /美亚柏科/i },
  { canonical: '顺丰', aliases: /顺丰|顺丰科技/i },
  { canonical: '同花顺', aliases: /同花顺/i },
  { canonical: '招银网络', aliases: /招银网络|招商银行|招行/i },
  { canonical: '金山', aliases: /金山办公|金山云|西山居/i },
  { canonical: '奇安信', aliases: /奇安信/i },
  { canonical: '深信服', aliases: /深信服/i },
  { canonical: '蔚来', aliases: /蔚来|蔚来汽车/i },
  { canonical: '理想汽车', aliases: /理想汽车|理想校招|理想实习|理想一面|理想二面/i },
  { canonical: '小鹏汽车', aliases: /小鹏汽车|小鹏校招|小鹏实习|小鹏一面|小鹏二面/i },
  { canonical: '比亚迪', aliases: /比亚迪|\bbyd\b/i },
  { canonical: '大疆', aliases: /大疆|\bdji\b/i },
  { canonical: 'OPPO', aliases: /\boppo\b/i },
  { canonical: 'vivo', aliases: /\bvivo\b/i },
  { canonical: '荣耀', aliases: /荣耀终端|荣耀校招|荣耀实习|荣耀一面|荣耀二面/i },
  { canonical: '联想', aliases: /联想集团|联想校招|联想实习|联想一面|联想二面/i },
  { canonical: '海康威视', aliases: /海康威视|海康/i },
  { canonical: '中兴', aliases: /中兴通讯|中兴校招|中兴实习|中兴一面|\bzte\b/i },
  { canonical: '科大讯飞', aliases: /科大讯飞|讯飞/i },
  { canonical: 'Shopee', aliases: /\bshopee\b|虾皮/i },
  { canonical: 'Shein', aliases: /\bshein\b|希音/i },
  { canonical: 'BOSS直聘', aliases: /boss直聘|看准网/i },
  { canonical: '月之暗面', aliases: /月之暗面|\bkimi\b|\bmoonshot\b/i },
  { canonical: '智谱AI', aliases: /智谱|\bzhipu\b/i },
  { canonical: 'MiniMax', aliases: /\bminimax\b|稀宇科技/i },
  { canonical: '阶跃星辰', aliases: /阶跃星辰/i },
  { canonical: 'DeepSeek', aliases: /\bdeepseek\b|深度求索/i },
  { canonical: '商汤', aliases: /商汤/i },
  { canonical: '微软', aliases: /微软|\bmicrosoft\b|\bmsra\b/i },
  { canonical: '亚马逊', aliases: /亚马逊|\bamazon\b|\baws\b/i },
];

export const KNOWN_COMPANIES = COMPANY_ALIASES.map((c) => c.canonical);

export function normalizeCompanyName(raw?: string): string {
  if (!raw) return '未知公司';
  const cleaned = raw.trim().replace(/^#+|#+$/g, '').trim();
  if (
    !cleaned ||
    /^(未知|未知公司|某厂|某大厂|某中厂|某小厂|某公司|某网络公司|AI初创|初创公司|不方便透露|匿名|中厂|小厂|大厂)$/.test(
      cleaned
    )
  ) {
    return '未知公司';
  }
  for (const entry of COMPANY_ALIASES) {
    if (entry.aliases.test(cleaned)) {
      return entry.canonical;
    }
  }
  return cleaned;
}

export function inferCompanyFromText(text: string): string {
  for (const entry of COMPANY_ALIASES) {
    if (entry.aliases.test(text)) {
      return entry.canonical;
    }
  }
  return '未知公司';
}

export function normalizeCategory(raw?: string): RecruitmentCategory {
  if (!raw) return '待分类';
  const s = raw.trim();
  if (/实习|暑期|日常实习|转正实习/i.test(s)) return '实习';
  if (/秋招|校招|应届|提前批|正式批/i.test(s)) return '秋招';
  return '待分类';
}

export function normalizeTrack(raw?: string): TrackDirection {
  if (!raw) return '待分类';
  const s = raw.trim().toLowerCase();
  if (/agent|大模型应用|ai应用|智能体|rag|langchain|langgraph|spring\s*ai|mcp|llm应用/.test(s)) {
    return 'Agent开发';
  }
  if (/java|后端|服务端|后台|spring|微服务/.test(s)) {
    return 'Java后端';
  }
  return '待分类';
}

export function sanitizePathSegment(input: string, fallback = '未知'): string {
  const cleaned = input
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[._]+|[._]+$/g, '')
    .slice(0, 48);
  return cleaned || fallback;
}
