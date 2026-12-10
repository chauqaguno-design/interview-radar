import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  renderInterviewMarkdown,
  resolveMarkdownPath,
  writeInterviewMarkdownFile,
} from '../src/main/storage/markdownWriter';
import type { StructuredInterview } from '../src/shared/types';

const sampleStructured: StructuredInterview = {
  isValidInterview: true,
  category: '实习',
  track: 'Java后端',
  secondaryTracks: ['Agent开发'],
  company: '字节跳动',
  department: '抖音电商',
  role: 'Java后端开发',
  round: '一面',
  publishDate: '2026-12-10',
  tags: ['MySQL', 'Redis', 'RAG'],
  baguSections: [
    {
      domain: 'MySQL与数据库',
      questions: ['InnoDB 的 B+ 树索引与聚簇索引原理？', 'MVCC 如何解决不可重复读？'],
    },
    {
      domain: 'RAG检索增强',
      questions: ['混合检索 + Rerank 如何提升召回准确率？'],
    },
  ],
  algorithms: ['反转链表 II（LeetCode 92）'],
  scenarios: ['秒杀场景库存扣减方案设计'],
  projectQuestions: ['拷打个人项目中的订单状态机表设计', '实习里的旧系统日志归档脚本'],
  notes: ['总时长 50 分钟'],
};

const tempDirs: string[] = [];

afterEach(() => {
  for (const d of tempDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

describe('markdownWriter', () => {
  it('resolves three-level and flat paths cleanly', () => {
    const base = path.join(os.tmpdir(), 'mj-test-paths');
    const p3 = resolveMarkdownPath({
      outputDir: base,
      layout: 'three-level',
      platform: 'nowcoder',
      postId: 'feed_12345',
      structured: sampleStructured,
    });
    expect(p3).toContain(path.join('实习', 'Java后端', '字节跳动'));
    expect(path.basename(p3)).toMatch(/^2026-12-10_字节跳动_Java后端_一面_牛客_[a-f0-9]{6}\.md$/);

    const pFlat = resolveMarkdownPath({
      outputDir: base,
      layout: 'flat',
      platform: 'xiaohongshu',
      postId: 'xhs_abcdef',
      structured: sampleStructured,
    });
    expect(pFlat).toContain(path.join('实习', '字节跳动'));
    expect(pFlat).not.toContain(path.join('实习', 'Java后端', '字节跳动'));
  });

  it('folds project questions in fold mode and completely removes them in strip mode', () => {
    const folded = renderInterviewMarkdown({
      id: 'id-1',
      platform: 'nowcoder',
      sourceUrl: 'https://www.nowcoder.com/discuss/1',
      createdAt: '2026-12-10T10:00:00Z',
      organizerMode: 'llm',
      structured: sampleStructured,
      projectPolicy: 'fold',
    });

    expect(folded).toContain('category: "实习"');
    expect(folded).toContain('track: "Java后端"');
    expect(folded).toContain('### MySQL与数据库');
    expect(folded).toContain('1. InnoDB 的 B+ 树索引与聚簇索引原理？');
    expect(folded).toContain('<details>');
    expect(folded).toContain('拷打个人项目中的订单状态机表设计');

    const stripped = renderInterviewMarkdown({
      id: 'id-1',
      platform: 'nowcoder',
      sourceUrl: 'https://www.nowcoder.com/discuss/1',
      createdAt: '2026-12-10T10:00:00Z',
      organizerMode: 'llm',
      structured: sampleStructured,
      projectPolicy: 'strip',
    });

    expect(stripped).not.toContain('<details>');
    expect(stripped).not.toContain('拷打个人项目中的订单状态机表设计');
    expect(stripped).toContain('已剔除 2 题');
  });

  it('writes single markdown file and cleans up old file when layout changes', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mj-writer-'));
    tempDirs.push(dir);

    const first = writeInterviewMarkdownFile({
      id: 'id-move',
      outputDir: dir,
      layout: 'three-level',
      platform: 'nowcoder',
      postId: 'feed_99',
      sourceUrl: 'https://www.nowcoder.com/feed/main/detail/99',
      createdAt: '2026-12-10T10:00:00Z',
      organizerMode: 'llm',
      structured: sampleStructured,
      projectPolicy: 'fold',
    });
    expect(fs.existsSync(first.filePath)).toBe(true);

    const moved = writeInterviewMarkdownFile({
      id: 'id-move',
      outputDir: dir,
      layout: 'flat',
      platform: 'nowcoder',
      postId: 'feed_99',
      sourceUrl: 'https://www.nowcoder.com/feed/main/detail/99',
      createdAt: '2026-12-10T10:00:00Z',
      organizerMode: 'llm',
      structured: sampleStructured,
      projectPolicy: 'strip',
      previousFilePath: first.filePath,
    });
    expect(fs.existsSync(moved.filePath)).toBe(true);
    expect(fs.existsSync(first.filePath)).toBe(false);
  });
});
