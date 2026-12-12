import fs from 'node:fs';
import path from 'node:path';
import skillRaw from './interview-classifier.skill.md';

export const VISION_TRANSCRIBE_PROMPT = `你是一个精准的中文面经识图提取助手。
用户会提供来自小红书或牛客的面经截图/长图。请将图片中的所有文字信息完整、准确地转录为纯文本，特别保留：
1. 标题、公司、岗位、实习/秋招、面试轮次；
2. 每一条面试官提问、手撕代码题、场景设计题和项目提问。

要求：
- 忠实还原图片里的题目，不要编造，不要补充答案或解析；
- 忽略水印、点赞评论栏、手机状态栏等界面噪音；
- 直接输出清晰分行的纯文本即可。`;

function stripFrontmatter(md: string): string {
  return md.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n*/, '').trim();
}

function loadSkillPrompt(): string {
  if (typeof skillRaw === 'string' && skillRaw.length > 100) {
    return stripFrontmatter(skillRaw);
  }
  const fallbackPath = path.resolve(__dirname, 'interview-classifier.skill.md');
  if (fs.existsSync(fallbackPath)) {
    return stripFrontmatter(fs.readFileSync(fallbackPath, 'utf-8'));
  }
  throw new Error('interview-classifier.skill.md 未加载');
}

export const INTERVIEW_ORGANIZER_SYSTEM_PROMPT = loadSkillPrompt();

export const BATCH_TRIAGE_SYSTEM_PROMPT = `你是“面经雷达”的极速批量初筛审核员。
用户目标岗位：Java 后端开发、通用后端开发、AI Agent 应用开发（工程岗）、AI 全栈开发（实习或秋招）。

你会一次收到多条来自牛客网/小红书的候选帖子摘要（包含 key、平台、标题、摘要、标签）。
你的任务是**快速决定每条帖子是否值得打开详情页抓取并整理**。

【判定原则】
- 必须淘汰（keep: false）：
  1. 明显是非目标岗位：运维/SRE、数据开发/数仓、纯前端（不含AI全栈/后端）、客户端（Android/iOS/Unity）、测试开发/测开、嵌入式/车载、网安/信安、产品经理/PE、大模型/NLP/评测算法研究员、华为OD社招机考攻略；
  2. 明显是非一手真实面经：50道/300题高频题详解（含完整答案）、题库大合集、方法论总结、单知识点科普追问文（如“A和B到底啥关系”“单Agent和多Agent怎么选”）、卖课/引流/晒Offer/求捞/简历包装帖；
  3. 纯投递打卡或求职进度日记（如“找日常实习第X天”“update一下找实习进度”“秋招投递记录/timeline”“求职复盘”），**除非**标题明确包含“附面经 / 面经 / 一面 / 二面 / 凉经”等字样。
- 应当保留（keep: true）：
  1. 明确属于目标 4 类开发岗的一手真实面试/凉经/面经记录；
  2. **保守放行原则**：如果帖子来自小红书且摘要为空（很可能是备忘录长图面经），只要标题包含面试/面经/实习/秋招/后端/Java/Agent/AI全栈且没有明显非目标岗位或广告特征，必须设为 keep: true，留待抓取图片后再精确判断！

只返回一个合法 JSON 对象，不要包含额外解释：
{
  "decisions": [
    { "key": "候选key", "keep": true, "reason": "极简理由(<=16字)" }
  ]
}`;

export function buildBatchTriagePrompt(
  items: Array<{
    key: string;
    platform: string;
    title: string;
    snippet?: string;
    topicTags?: string[];
    publishDate?: string;
  }>
): string {
  const blocks = items.map((item, idx) => {
    const lines = [
      `[${idx + 1}] key=${item.key} | 平台=${item.platform} | 日期=${item.publishDate || '未知'}`,
      `标题：${item.title || '（无标题）'}`,
    ];
    if (item.topicTags && item.topicTags.length > 0) {
      lines.push(`标签：${item.topicTags.join('、')}`);
    }
    if (item.snippet && item.snippet.trim()) {
      lines.push(`摘要：${item.snippet.trim().slice(0, 260)}`);
    } else {
      lines.push('摘要：（无文字摘要，可能为长图笔记）');
    }
    return lines.join('\n');
  });

  return [
    `请一次性快速审核以下 ${items.length} 条候选帖子，并按 JSON 格式返回全部 ${items.length} 条的 decisions：`,
    '',
    blocks.join('\n\n---\n\n'),
  ].join('\n');
}

export function buildBatchExtractionPrompt(
  posts: Array<{
    postKey: string;
    platform: string;
    title: string;
    content: string;
    publishDate?: string;
    matchedKeyword?: string;
    companyHints?: string[];
    topicTags?: string[];
  }>
): string {
  const blocks = posts.map((p, idx) => {
    const body = buildUserExtractionPrompt({
      platform: p.platform,
      title: p.title,
      content: p.content,
      publishDate: p.publishDate,
      matchedKeyword: p.matchedKeyword,
      companyHints: p.companyHints,
      topicTags: p.topicTags,
    });
    return `====== 第 ${idx + 1} 篇（postKey="${p.postKey}"）======\n${body}`;
  });

  return [
    `【批量整理任务】下面共有 ${posts.length} 篇独立帖子。请严格按照系统 Skill 的四道门禁、正反校准样例与 JSON 字段规范，**逐篇独立判定并抽取**，严禁跨帖子串题或混用公司名！`,
    '请只返回一个严格合法的 JSON 对象，结构为：',
    '{ "results": [ { "postKey": "对应每篇的postKey", "qualityCheck": {...}, "isValidInterview": true/false, "rejectReason": "...", "category": "...", "track": "...", "secondaryTracks": [], "company": "...", "department": "", "role": "...", "round": "...", "publishDate": "YYYY-MM-DD", "tags": [], "baguSections": [], "algorithms": [], "scenarios": [], "projectQuestions": [], "notes": [] } ] }',
    `务必确保 results 数组包含全部 ${posts.length} 篇的对应结果（每篇都带原样 postKey）。`,
    '',
    blocks.join('\n\n'),
  ].join('\n');
}

export function buildUserExtractionPrompt(params: {
  platform: string;
  title: string;
  content: string;
  publishDate?: string;
  matchedKeyword?: string;
  companyHints?: string[];
  topicTags?: string[];
  ocrSupplement?: string;
}): string {
  const parts = [
    `来源平台：${params.platform}`,
    `原始标题：${params.title || '（无标题）'}`,
    `参考发布日期：${params.publishDate || new Date().toISOString().slice(0, 10)}`,
  ];
  if (params.companyHints && params.companyHints.length > 0) {
    parts.push(`平台官方关联公司标签：${params.companyHints.join('、')}`);
  }
  if (params.topicTags && params.topicTags.length > 0) {
    parts.push(`帖子话题标签：${params.topicTags.join('、')}`);
  }
  if (params.matchedKeyword) {
    parts.push(`命中订阅词：${params.matchedKeyword}`);
  }
  parts.push('', '=== 原始正文 ===', params.content || '（正文为空）');
  if (params.ocrSupplement) {
    parts.push('', '=== 图片识图提取内容 ===', params.ocrSupplement);
  }
  return parts.join('\n');
}
