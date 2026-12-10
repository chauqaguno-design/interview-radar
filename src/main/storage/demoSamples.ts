import type { Platform, StructuredInterview } from '../../shared/types';

export interface DemoSampleSeed {
  platform: Platform;
  postId: string;
  sourceUrl: string;
  rawTitle: string;
  structured: StructuredInterview;
}

export const DEMO_SAMPLES: DemoSampleSeed[] = [
  {
    platform: 'nowcoder',
    postId: 'demo-bytedance-java-intern-01',
    sourceUrl: 'https://www.nowcoder.com/feed/main/detail/demo-java-intern',
    rawTitle: '字节跳动 抖音电商 Java后端暑期实习一面凉经（纯干货）',
    structured: {
      isValidInterview: true,
      category: '实习',
      track: 'Java后端',
      secondaryTracks: [],
      company: '字节跳动',
      department: '抖音电商',
      role: 'Java后端开发',
      round: '一面',
      publishDate: new Date().toISOString().slice(0, 10),
      tags: ['MySQL', 'Redis', 'JUC', 'JVM', '手撕链表'],
      baguSections: [
        {
          domain: 'JUC并发编程',
          questions: [
            'ConcurrentHashMap 在 JDK 1.8 中如何保证线程安全？为什么放弃分段锁？',
            'ThreadLocal 的底层实现原理是什么？为什么会出现内存泄漏，如何规避？',
            '线程池核心参数有哪些？任务提交流程和拒绝策略分别怎么选？',
          ],
        },
        {
          domain: 'MySQL与数据库',
          questions: [
            'InnoDB 为什么使用 B+ 树而不是 B 树或跳表做索引？',
            '什么是回表和索引下推（ICP）？联合索引最左前缀失效的常见场景？',
            'RR 隔离级别下 MVCC 和 Next-Key Lock 分别是如何解决不可重复读和幻读的？',
          ],
        },
        {
          domain: 'Redis与缓存',
          questions: [
            'Redis 持久化 RDB 和 AOF 的底层机制（fork COW、rewrite）及混合持久化优缺点？',
            '缓存穿透、击穿、雪崩分别怎么定位和防护？',
          ],
        },
        {
          domain: 'JVM虚拟机',
          questions: [
            'G1 垃圾收集器的 Region 划分和 Mixed GC 触发条件是什么？',
          ],
        },
      ],
      algorithms: ['K 个一组翻转链表（LeetCode 25），要求 O(1) 额外空间复杂度'],
      scenarios: ['高并发秒杀下单场景下，如何防止库存超卖并兼顾吞吐量？'],
      projectQuestions: [
        '原作者校园二手交易项目中订单表分库分表键为什么选 user_id',
        '原作者实习里做的营销活动配置中心如何保证灰度发布不串流',
      ],
      notes: ['全程约 55 分钟，八股追问较深，最后 15 分钟手撕算法。'],
    },
  },
  {
    platform: 'xiaohongshu',
    postId: 'demo-ali-agent-autumn-01',
    sourceUrl: 'https://www.xiaohongshu.com/explore/demo-agent-autumn',
    rawTitle: '阿里通义 AI Agent 应用开发秋招一面（含 Java+Agent 工程问题）',
    structured: {
      isValidInterview: true,
      category: '秋招',
      track: 'Agent开发',
      secondaryTracks: ['Java后端'],
      company: '阿里巴巴',
      department: '通义实验室',
      role: 'AI Agent 应用开发工程师',
      round: '一面',
      publishDate: new Date().toISOString().slice(0, 10),
      tags: ['RAG', 'ReAct', 'MCP', 'Function Calling', 'Eval', 'Spring AI'],
      baguSections: [
        {
          domain: 'Agent核心架构与编排',
          questions: [
            'ReAct、Plan-and-Execute、Reflexion 三种 Agent 范式各自的适用边界和失败模式是什么？',
            'Multi-Agent 系统中 Supervisor 与 Handoff 编排有什么区别？如何避免 Agent 间死循环调用？',
          ],
        },
        {
          domain: 'RAG工程落地（切分/检索/重排）',
          questions: [
            'RAG 召回率低和答案幻觉分别怎么排查？混合检索（BM25 + 向量）+ Rerank 的链路如何设计？',
            '长文档切片（Chunking）有哪些常见策略，父子文档索引解决什么问题？',
          ],
        },
        {
          domain: 'Tool Use与MCP协议',
          questions: [
            'Function Calling 中工具数量过多导致上下文膨胀、选错工具，工程上怎么优化？',
            'MCP（Model Context Protocol）相比直接写 Function Calling Schema 带来了哪些解耦价值？',
          ],
        },
        {
          domain: 'Memory与上下文工程',
          questions: [
            '多轮对话下上下文窗口超限时，滑动窗口、摘要压缩、长期记忆检索各自如何取舍？',
          ],
        },
        {
          domain: 'Agent工程化与稳定性评测',
          questions: [
            '如何搭建一套可回归的 Agent 自动化评测（Eval）体系？线上首字延迟（TTFT）怎么优化？',
            'Java 后端接入大模型流式输出（SSE）时，如何处理高并发连接和超时中断？',
          ],
        },
      ],
      algorithms: ['手写一个简化版 ReAct Agent 执行循环伪代码（包含最大步数保护、工具异常重试与上下文截断）'],
      scenarios: ['设计一个企业内部研发助手 Agent：支持代码库 RAG 检索 + 查日志工具调用 + 高危操作人工审批'],
      projectQuestions: [
        '原作者毕设里的多模态客服机器人离线评测集是如何人工标注的',
        '原作者实习项目里对内部 Jira 插件做的权限鉴权细节',
      ],
      notes: ['小红书长图笔记转整理示例，面试官重点考察 Agent 工程落地稳定性与 Java 异步流式经验。'],
    },
  },
];
