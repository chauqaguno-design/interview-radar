import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import type { AgyCliConfig, AgyCliStatus, AgyModelOption } from '../../shared/types';

export function resolveAgyExecutable(customPath?: string): string | null {
  const candidates: string[] = [];
  if (customPath && customPath.trim()) {
    candidates.push(customPath.trim());
  }

  const localAppData = process.env.LOCALAPPDATA || '';
  const appData = process.env.APPDATA || '';
  const userProfile = process.env.USERPROFILE || os.homedir();

  if (process.platform === 'win32') {
    if (localAppData) {
      candidates.push(path.join(localAppData, 'agy', 'bin', 'agy.exe'));
    }
    candidates.push(path.join(userProfile, '.gemini', 'antigravity', 'bin', 'agy.exe'));
    if (appData) {
      candidates.push(path.join(appData, 'Antigravity', 'bin', 'agy.exe'));
    }
  } else {
    candidates.push(
      path.join(userProfile, '.local', 'bin', 'agy'),
      path.join(userProfile, '.gemini', 'antigravity', 'bin', 'agy'),
      '/usr/local/bin/agy'
    );
  }

  // Also scan PATH entries explicitly so Electron GUI app (whose PATH can be trimmed) finds it reliably
  const pathEnv = process.env.PATH || '';
  const ext = process.platform === 'win32' ? 'agy.exe' : 'agy';
  for (const dir of pathEnv.split(path.delimiter)) {
    const trimmed = dir.trim();
    if (!trimmed) continue;
    candidates.push(path.join(trimmed, ext));
  }

  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function runProcess(
  executable: string,
  args: string[],
  timeoutMs = 120_000,
  cwd?: string
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, {
      cwd: cwd || os.tmpdir(),
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env },
    });

    let stdout = '';
    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill();
      } catch {
        // ignore kill error
      }
      reject(new Error(`Antigravity CLI 执行超时 (${Math.round(timeoutMs / 1000)}s)`));
    }, timeoutMs);

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf-8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf-8');
    });

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

export function parseAgyModelsOutput(output: string): AgyModelOption[] {
  const models: AgyModelOption[] = [];
  const seen = new Set<string>();
  for (const rawLine of output.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('Fetching ')) continue;
    const parts = line.split(/\t+/);
    if (parts.length < 2) continue;
    const id = parts[0].trim();
    const label = parts.slice(1).join(' ').trim();
    if (!id || !label || seen.has(id)) continue;
    seen.add(id);
    models.push({ id, label });
  }
  return models;
}

export function parseAgyJsonEnvelope(stdout: string): {
  status: string;
  response: string;
  durationSeconds?: number;
} {
  const trimmed = stdout.trim();
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    // Fallback if CLI printed plain text
    return { status: 'SUCCESS', response: trimmed };
  }
  try {
    const parsed = JSON.parse(trimmed.slice(firstBrace, lastBrace + 1)) as {
      status?: string;
      response?: string;
      error?: string;
      duration_seconds?: number;
    };
    if (typeof parsed.response === 'string') {
      return {
        status: parsed.status || 'SUCCESS',
        response: parsed.response,
        durationSeconds: parsed.duration_seconds,
      };
    }
    if (parsed.error) {
      throw new Error(parsed.error);
    }
    return { status: parsed.status || 'SUCCESS', response: trimmed };
  } catch (err) {
    if (err instanceof Error && !err.message.includes('JSON')) throw err;
    return { status: 'SUCCESS', response: trimmed };
  }
}

export async function detectAgyCli(customPath?: string): Promise<AgyCliStatus> {
  const executable = resolveAgyExecutable(customPath);
  if (!executable) {
    return {
      installed: false,
      executablePath: '',
      version: '',
      detail: '未在本机检测到 agy.exe，请先安装 Antigravity CLI 或手动填写可执行文件路径',
    };
  }

  try {
    const res = await runProcess(executable, ['--version'], 10_000);
    const version = (res.stdout || res.stderr || '').trim().split(/\r?\n/)[0] || '未知版本';
    if (res.code !== 0) {
      return {
        installed: false,
        executablePath: executable,
        version: '',
        detail: `找到文件但执行失败：${(res.stderr || res.stdout).slice(0, 160)}`,
      };
    }
    return {
      installed: true,
      executablePath: executable,
      version,
      detail: `已就绪（${executable}）`,
    };
  } catch (err) {
    return {
      installed: false,
      executablePath: executable,
      version: '',
      detail: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function listAgyModels(customPath?: string): Promise<AgyModelOption[]> {
  const executable = resolveAgyExecutable(customPath);
  if (!executable) return [];
  try {
    const res = await runProcess(executable, ['models'], 20_000);
    if (res.code !== 0) return [];
    return parseAgyModelsOutput(res.stdout);
  } catch {
    return [];
  }
}

function writeDataUrlToFile(dataUrl: string, baseDir: string, index: number): string | null {
  const match = /^data:image\/([a-zA-Z0-9+.-]+);base64,([\s\S]+)$/.exec(dataUrl);
  if (!match) return null;
  let ext = match[1].toLowerCase();
  if (ext === 'jpeg') ext = 'jpg';
  if (!['png', 'jpg', 'webp', 'gif'].includes(ext)) ext = 'png';
  const filePath = path.join(baseDir, `image_${index}.${ext}`);
  fs.writeFileSync(filePath, Buffer.from(match[2], 'base64'));
  return filePath;
}

export async function callAgyCli(params: {
  config: AgyCliConfig;
  systemPrompt: string;
  userContent: string;
  imageDataUrls?: string[];
  timeoutMs?: number;
}): Promise<{ response: string; usedVision: boolean }> {
  const executable = resolveAgyExecutable(params.config.executablePath);
  if (!executable) {
    throw new Error('未找到本机 Antigravity CLI (agy.exe)，请在「偏好设置」检查路径或切换为 OpenAI API');
  }

  const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), `mj-agy-${crypto.randomBytes(4).toString('hex')}-`));
  try {
    const postFilePath = path.join(stageDir, 'raw_post.txt');
    fs.writeFileSync(postFilePath, params.userContent, 'utf-8');

    const savedImages: string[] = [];
    if (params.config.enableVision && params.imageDataUrls && params.imageDataUrls.length > 0) {
      for (let i = 0; i < Math.min(6, params.imageDataUrls.length); i++) {
        const saved = writeDataUrlToFile(params.imageDataUrls[i], stageDir, i + 1);
        if (saved) savedImages.push(saved);
      }
    }

    const timeoutSec = Math.max(30, Math.round((params.timeoutMs ?? 120_000) / 1000));
    const args: string[] = [
      '--disable-slash-commands',
      '--output-format',
      'json',
      '--effort',
      params.config.effort || 'low',
      '--print-timeout',
      `${timeoutSec}s`,
    ];

    if (params.config.model && params.config.model.trim()) {
      args.push('--model', params.config.model.trim());
    }

    let promptText: string;
    // Windows CreateProcess supports up to 32,767 chars; keep <=12k userContent on 1-turn zero-tool fast path
    const isShortTextOnly = savedImages.length === 0 && params.userContent.length <= 12000;

    if (isShortTextOnly) {
      // Fast 1-turn path with zero file-tool overhead
      promptText = [
        params.systemPrompt,
        '',
        '【重要执行指令】直接根据下方原始内容输出严格合法的 JSON 对象，不要调用任何工具，不要输出多余解释。',
        '',
        params.userContent,
      ].join('\n');
    } else {
      // Stage directory path: supports long posts AND native multimodal image inspection via read_file!
      args.push('--add-dir', stageDir);
      const imageLines =
        savedImages.length > 0
          ? [
              `此外，请务必调用 read_file 依次查看以下 ${savedImages.length} 张面经截图（小红书/牛客配图），将图中的面试题目一并提取整理（不要编造，不要生成答案）：`,
              ...savedImages.map((p, idx) => `${idx + 1}. ${p}`),
            ]
          : [];
      promptText = [
        params.systemPrompt,
        '',
        `【重要执行指令】请调用 read_file 读取原始帖子文本文件：${postFilePath}`,
        ...imageLines,
        '读取完成后，直接输出严格合法的 JSON 对象，不要输出任何额外说明或答案。',
      ].join('\n');
    }

    args.push('-p', promptText);

    // Always use os.tmpdir() as cwd so Windows never locks stageDir with EBUSY on cleanup.
    // Retry up to 2 times with backoff on transient proxy/network EOF hiccups (e.g. loadCodeAssist EOF).
    let res = await runProcess(executable, args, (timeoutSec + 15) * 1000, os.tmpdir());
    for (let retry = 1; retry <= 2 && res.code !== 0; retry++) {
      const errOut = (res.stderr || res.stdout || '').trim();
      if (!/EOF|ECONNRESET|ETIMEDOUT|TLS|FetchAvailableModels|socket hang up|connection reset|context deadline/i.test(errOut)) {
        break;
      }
      await new Promise((r) => setTimeout(r, retry * 2500));
      res = await runProcess(executable, args, (timeoutSec + 15) * 1000, os.tmpdir());
    }
    if (res.code !== 0) {
      const errDetail = (res.stderr || res.stdout || '').trim().slice(0, 260);
      throw new Error(`Antigravity CLI 返回异常 (exit ${res.code})：${errDetail}`);
    }

    const envelope = parseAgyJsonEnvelope(res.stdout);
    if (envelope.status && envelope.status !== 'SUCCESS') {
      throw new Error(`Antigravity CLI 执行状态异常：${envelope.status}`);
    }

    return {
      response: envelope.response,
      usedVision: savedImages.length > 0,
    };
  } finally {
    try {
      fs.rmSync(stageDir, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 });
    } catch {
      // Never fail a completed AI extraction due to transient Windows temp dir lock
    }
  }
}

export async function testAgyCliConnection(
  config: AgyCliConfig
): Promise<{ ok: boolean; message: string }> {
  const status = await detectAgyCli(config.executablePath);
  if (!status.installed) {
    return { ok: false, message: status.detail };
  }

  try {
    const start = Date.now();
    const { response } = await callAgyCli({
      config: { ...config, enableVision: false },
      systemPrompt: '你是一个连通性测试助手。不要调用任何工具。',
      userContent: '请只回复 OK',
      timeoutMs: 45_000,
    });
    const sec = ((Date.now() - start) / 1000).toFixed(1);
    return {
      ok: true,
      message: `Antigravity CLI (${status.version}) 连接成功（${sec}s，返回：${response.trim().slice(0, 24)}）`,
    };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : String(err) };
  }
}
