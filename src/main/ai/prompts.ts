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
