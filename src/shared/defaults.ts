import type { AppSettings, KeywordSubscription, ModelPreset } from './types';

export const MODEL_PRESETS: ModelPreset[] = [
  {
    id: 'deepseek',
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultTextModel: 'deepseek-chat',
    defaultVisionModel: '',
    note: '性价比极高的纯文本整理模型；小红书图片识图可在下方视觉模型单独配置通义千问 VL / 豆包 / Gemini',
  },
  {
    id: 'dashscope',
    name: '阿里百炼 / 通义千问',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultTextModel: 'qwen-plus',
    defaultVisionModel: 'qwen-vl-max',
    note: '文本与视觉识图可用同一个 API Key，对中文面经和长截图识别稳定',
  },
  {
    id: 'volcengine',
    name: '火山引擎 / 豆包',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    defaultTextModel: 'doubao-1-5-pro-32k-250115',
    defaultVisionModel: 'doubao-1-5-vision-pro-32k-250115',
    note: '请确认模型名或推理接入点 ID (ep-xxx) 与火山控制台一致',
  },
  {
    id: 'gemini',
    name: 'Google Gemini (OpenAI 兼容)',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultTextModel: 'gemini-2.5-flash',
    defaultVisionModel: 'gemini-2.5-flash',
    note: '单模型同时支持文本整理与小红书多图识别',
  },
  {
    id: 'zhipu',
    name: '智谱 GLM',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    defaultTextModel: 'glm-4-flash',
    defaultVisionModel: 'glm-4v-flash',
    note: '支持免费/低成本轻量文本与视觉模型',
  },
  {
    id: 'custom',
    name: '自定义 OpenAI 兼容接口',
    baseUrl: 'https://api.openai.com/v1',
    defaultTextModel: 'gpt-4o-mini',
    defaultVisionModel: 'gpt-4o-mini',
    note: '兼容任意 OpenAI /v1/chat/completions 中转或自建网关（如 Ollama / OneAPI）',
  },
];

export const DEFAULT_SUBSCRIPTIONS: KeywordSubscription[] = [
  {
    id: 'sub-java-intern',
    keyword: 'Java 实习 面经',
    trackHint: 'Java后端',
    categoryHint: '实习',
    platforms: ['nowcoder', 'xiaohongshu'],
    enabled: true,
  },
  {
    id: 'sub-java-autumn',
    keyword: 'Java 秋招 面经',
    trackHint: 'Java后端',
    categoryHint: '秋招',
    platforms: ['nowcoder', 'xiaohongshu'],
    enabled: true,
  },
  {
    id: 'sub-agent-intern',
    keyword: 'AI Agent 开发 实习 面经',
    trackHint: 'Agent开发',
    categoryHint: '实习',
    platforms: ['nowcoder', 'xiaohongshu'],
    enabled: true,
  },
  {
    id: 'sub-agent-autumn',
    keyword: 'AI Agent 开发 秋招 面经',
    trackHint: 'Agent开发',
    categoryHint: '秋招',
    platforms: ['nowcoder', 'xiaohongshu'],
    enabled: true,
  },
  {
    id: 'sub-llm-app',
    keyword: '大模型应用开发 面经',
    trackHint: 'Agent开发',
    platforms: ['nowcoder', 'xiaohongshu'],
    enabled: true,
  },
];

export function createDefaultSettings(defaultOutputDir: string): AppSettings {
  return {
    outputDir: defaultOutputDir,
    directoryLayout: 'three-level',
    projectPolicy: 'fold',
    theme: 'light',
    dailyScheduleEnabled: true,
    dailyScheduleTime: '21:30',
    catchUpOnStartup: true,
    autoLaunch: false,
    minimizeToTray: true,
    maxPostsPerKeyword: 8,
    nowcoderEnabled: true,
    xiaohongshuEnabled: true,
    subscriptions: DEFAULT_SUBSCRIPTIONS,
    aiEngine: 'agy-cli',
    agyCli: {
      executablePath: '',
      model: 'gemini-4-hydrogen-low',
      effort: 'low',
      enableVision: true,
    },
    textModel: {
      providerPreset: 'deepseek',
      baseUrl: 'https://api.deepseek.com/v1',
      apiKey: '',
      model: 'deepseek-chat',
    },
    visionModel: {
      enabled: true,
      reuseTextConfig: false,
      providerPreset: 'dashscope',
      baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      apiKey: '',
      model: 'qwen-vl-max',
    },
  };
}
