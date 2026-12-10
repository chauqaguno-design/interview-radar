import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  DirectoryLayout,
  OrganizerMode,
  Platform,
  ProjectPolicy,
  StructuredInterview,
} from '../../shared/types';
import { sanitizePathSegment } from '../../shared/taxonomy';

const PLATFORM_LABELS: Record<Platform, string> = {
  nowcoder: '牛客',
  xiaohongshu: '小红书',
  manual: '手动录入',
};

function yamlString(val: string): string {
  const escaped = val.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ');
  return `"${escaped}"`;
}

function yamlList(items: string[]): string {
  if (!items.length) return '[]';
  return `[${items.map((x) => yamlString(x)).join(', ')}]`;
}

export function shortPostHash(platform: Platform, postId: string): string {
  return crypto.createHash('sha1').update(`${platform}:${postId}`).digest('hex').slice(0, 6);
}

export function resolveMarkdownPath(params: {
  outputDir: string;
  layout: DirectoryLayout;
  platform: Platform;
  postId: string;
  structured: StructuredInterview;
}): string {
  const { outputDir, layout, platform, postId, structured } = params;
  const catSeg = sanitizePathSegment(structured.category, '待分类');
  const trackSeg = sanitizePathSegment(structured.track, '待分类');
  const companySeg = sanitizePathSegment(structured.company, '未知公司');
  const roundSeg = sanitizePathSegment(structured.round, '面经');
  const dateSeg = /^\d{4}-\d{2}-\d{2}$/.test(structured.publishDate)
    ? structured.publishDate
    : new Date().toISOString().slice(0, 10);
  const platformLabel = PLATFORM_LABELS[platform];
  const hash = shortPostHash(platform, postId);

  const fileName = `${dateSeg}_${companySeg}_${trackSeg}_${roundSeg}_${platformLabel}_${hash}.md`;

  if (layout === 'flat') {
    return path.join(outputDir, catSeg, companySeg, fileName);
  }

  // three-level: 类别 / 方向 / 公司 (avoid 重复 待分类/待分类)
  if (catSeg === '待分类' && trackSeg === '待分类') {
    return path.join(outputDir, '待分类', companySeg, fileName);
  }
  return path.join(outputDir, catSeg, trackSeg, companySeg, fileName);
}

export function renderInterviewMarkdown(params: {
  id: string;
  platform: Platform;
  sourceUrl: string;
  createdAt: string;
  organizerMode: OrganizerMode;
  structured: StructuredInterview;
  projectPolicy: ProjectPolicy;
}): string {
  const { id, platform, sourceUrl, createdAt, organizerMode, structured, projectPolicy } = params;
  const platformLabel = PLATFORM_LABELS[platform];
  const baguCount = structured.baguSections.reduce((sum, s) => sum + s.questions.length, 0);
  const codingCount = structured.algorithms.length + structured.scenarios.length;
  const projectCount = structured.projectQuestions.length;

  const lines: string[] = [
    '---',
    `id: ${yamlString(id)}`,
    `category: ${yamlString(structured.category)}`,
    `track: ${yamlString(structured.track)}`,
    `secondary_tracks: ${yamlList(structured.secondaryTracks)}`,
    `company: ${yamlString(structured.company)}`,
    `department: ${yamlString(structured.department || '')}`,
    `role: ${yamlString(structured.role)}`,
    `round: ${yamlString(structured.round)}`,
    `source: ${yamlString(platformLabel)}`,
    `publish_date: ${yamlString(structured.publishDate)}`,
    `collected_at: ${yamlString(createdAt)}`,
    `source_url: ${yamlString(sourceUrl)}`,
    `organizer: ${yamlString(organizerMode)}`,
    `tags: ${yamlList(structured.tags)}`,
    '---',
    '',
  ];

  const deptPart = structured.department ? ` - ${structured.department}` : '';
  lines.push(`# ${structured.company}${deptPart} · ${structured.role}（${structured.round} / ${structured.category}）`);
  lines.push('');

  const metaItems = [
    `**来源**：${platformLabel}`,
    `**方向**：${structured.track}${structured.secondaryTracks.length ? ` + ${structured.secondaryTracks.join(' / ')}` : ''}`,
    `**日期**：${structured.publishDate}`,
    `**八股**：${baguCount} 题`,
    `**手撕/场景**：${codingCount} 题`,
  ];
  if (projectCount > 0) {
    metaItems.push(
      projectPolicy === 'fold'
        ? `**项目题**：已隔离 ${projectCount} 题（文末折叠）`
        : `**项目题**：已剔除 ${projectCount} 题`
    );
  }
  lines.push(`> ${metaItems.join(' ｜ ')}`);
  if (sourceUrl) {
    lines.push(`> 原文链接：[点击查看原帖](${sourceUrl})`);
  }
  lines.push('');

  // Section 1: 八股
  lines.push('## 一、核心八股（仅问题清单）');
  lines.push('');
  if (structured.baguSections.length === 0) {
    lines.push('_本篇未提取到通用八股问题。_');
    lines.push('');
  } else {
    let qIndex = 1;
    for (const sec of structured.baguSections) {
      if (!sec.questions.length) continue;
      lines.push(`### ${sec.domain}`);
      lines.push('');
      for (const q of sec.questions) {
        lines.push(`${qIndex}. ${q.trim()}`);
        qIndex += 1;
      }
      lines.push('');
    }
  }

  // Section 2: Algorithms & Scenarios
  if (structured.algorithms.length > 0 || structured.scenarios.length > 0) {
    lines.push('## 二、手撕算法与场景设计');
    lines.push('');
    if (structured.algorithms.length > 0) {
      lines.push('### 手撕代码 / 算法 / SQL');
      lines.push('');
      for (const item of structured.algorithms) {
        lines.push(`- ${item.trim()}`);
      }
      lines.push('');
    }
    if (structured.scenarios.length > 0) {
      lines.push('### 场景与架构设计');
      lines.push('');
      for (const item of structured.scenarios) {
        lines.push(`- ${item.trim()}`);
      }
      lines.push('');
    }
  }

  // Section 3: Brief process notes
  if (structured.notes.length > 0) {
    lines.push('## 三、面试节奏与备注');
    lines.push('');
    for (const note of structured.notes) {
      lines.push(`- ${note.trim()}`);
    }
    lines.push('');
  }

  // Optional folded project questions
  if (projectPolicy === 'fold' && structured.projectQuestions.length > 0) {
    lines.push('---');
    lines.push('');
    lines.push('<details>');
    lines.push(`<summary>原作者个人项目拷打（已隔离，共 ${structured.projectQuestions.length} 题，点击展开）</summary>`);
    lines.push('');
    for (const pq of structured.projectQuestions) {
      lines.push(`- ${pq.trim()}`);
    }
    lines.push('');
    lines.push('</details>');
    lines.push('');
  }

  return lines.join('\n');
}

export function writeInterviewMarkdownFile(params: {
  id: string;
  outputDir: string;
  layout: DirectoryLayout;
  platform: Platform;
  postId: string;
  sourceUrl: string;
  createdAt: string;
  organizerMode: OrganizerMode;
  structured: StructuredInterview;
  projectPolicy: ProjectPolicy;
  previousFilePath?: string;
}): { filePath: string; markdown: string } {
  const filePath = resolveMarkdownPath({
    outputDir: params.outputDir,
    layout: params.layout,
    platform: params.platform,
    postId: params.postId,
    structured: params.structured,
  });

  const markdown = renderInterviewMarkdown({
    id: params.id,
    platform: params.platform,
    sourceUrl: params.sourceUrl,
    createdAt: params.createdAt,
    organizerMode: params.organizerMode,
    structured: params.structured,
    projectPolicy: params.projectPolicy,
  });

  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, markdown, 'utf-8');

  // If moving file because directory layout or metadata changed, clean up old path
  if (
    params.previousFilePath &&
    path.resolve(params.previousFilePath) !== path.resolve(filePath) &&
    fs.existsSync(params.previousFilePath)
  ) {
    try {
      fs.unlinkSync(params.previousFilePath);
    } catch {
      // ignore cleanup failures
    }
  }

  return { filePath, markdown };
}
