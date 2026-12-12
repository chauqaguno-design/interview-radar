<div align="center">

<img src="assets/icon.png" width="84" height="84" alt="Interview Radar Logo" />

# Interview Radar · 面经雷达

**面向 Java 后端开发 & AI Agent 应用开发（工程岗）求职者的桌面端面经搜集、AI 去噪沉淀与刷题追踪工具**

[![Electron](https://img.shields.io/badge/Electron-35-47848F?style=flat-square&logo=electron&logoColor=white)](https://www.electronjs.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=111)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![SQLite](https://img.shields.io/badge/SQLite-sql.js-003B57?style=flat-square&logo=sqlite&logoColor=white)](https://sql.js.org/)
[![Platform](https://img.shields.io/badge/Platform-Windows%20x64-0078D6?style=flat-square&logo=windows&logoColor=white)](#快速开始)
[![License](https://img.shields.io/badge/License-MIT-10B981?style=flat-square)](LICENSE)

[核心亮点](#核心亮点) · [功能预览](#功能预览) · [系统架构](#系统架构) · [输出效果](#输出效果) · [快速开始](#快速开始) · [合规声明](#合规与使用声明)

</div>

---

## 为什么做 Interview Radar？

准备 **实习 / 秋招**（Java 后端 & AI Agent 应用开发岗）时，每天刷牛客和小红书有三个高频痛点：

| 传统刷面经痛点 | Interview Radar 的解法 |
| :--- | :--- |
| 水贴、卖课广告、纯晒 OC 与纯算法研究员面经混在一起，筛选极耗时间 | 自动过滤水贴与**纯大模型算法岗**（预训练/SFT/RLHF 推导），聚焦 **Java 后端 + Agent 工程开发岗** |
| 别人面经里大量「拷打个人简历项目」的细节对自己没参考价值，干扰复习通用八股 | 自动将**原作者私人项目题隔离**（支持文末折叠或彻底剔除），只提炼干净的八股与手撕问题清单（**不生成答案**） |
| 刷过的帖子散落各处，很难沉淀成个人知识库，也记不清每篇看到哪了 | **一帖一文件**按 `实习或秋招 / 方向 / 公司` 落本地 `.md`（兼容 Obsidian / Typora），内置 `未看 / 在看 / 已完成` 与逐题勾选进度条 |

---

## 核心亮点

- **双平台内置会话，免手动抓 Cookie**
  内置独立隔离 Chromium 登录窗口，一键扫码登录 **牛客网** 与 **小红书**，会话严格存储在本地磁盘；遇到风控安全验证时自动暂停并提醒人工确认，绝不硬刚反爬。
- **每日定时一爬 + 历史时间段探索**
  支持每天固定时间自动低频同步 1 次（含开机补跑、托盘常驻）；也支持按 **`近 3/7/14/30/90 天` 或自定义起止日期** 回溯探索牛客多页与小红书最新笔记，支持随时中途停止并保留已入库成果。
- **双 AI 引擎：默认直连本机 Antigravity CLI（免 API Key）**
  自动探测电脑上的 `agy.exe`，复用当前账号完成文本清洗与**小红书长图截图原生识图**；也支持一键切换任意 OpenAI 兼容接口（DeepSeek / 阿里百炼 Qwen / 豆包 / Gemini / 智谱 / 自定义网关）。
- **Java 后端 + Agent 开发岗专属知识域**
  * **Java 后端域**：Java 基础与集合、JUC 并发、JVM、MySQL、Redis、Spring 与微服务、MQ、计网、操作系统、分布式高并发。
  * **Agent 开发域（工程岗）**：Prompt 工程与结构化输出、RAG 工程落地、Agent 核心架构与编排、Tool Use & MCP 协议、Memory 与上下文工程、Agent 工程化与稳定性评测。
  * **智能公司识别**：精准提取牛客官方 `#公司#` 标签与小红书话题标签，内置校招黑话归一化（如 `哔站/B站 → 哔哩哔哩`、`鹅厂 → 腾讯`、`薯 → 小红书` 等）。
- **四级层级「八股母题」学习与背诵自测系统**
  从近 90 天高频真实面经中提炼 **3 大战场 → 17 个知识领域 → 41 个核心母题单元 → 150+ 高频真题自测项**（覆盖 Java 后端 24 单元 + AI Agent 工程 15 单元 + 场景/手撕 2 单元）。每个单元提供「核心母题 + 破题因果骨架 + 遮罩背诵自测 + 逐题勾选进度 + 个人复盘笔记 + 库内真实面经一键联动」，支持一键同步导出含 `[x]` 进度的 Markdown 总纲。
- **交互式刷题进度追踪**
  阅读区支持手动标记 `未看 / 在看 / 已完成`、拖动 `0%–100%` 完成度滑块，或直接**逐题点击打勾**自动换算掌握度，同步展示在左侧面经卡片迷你进度条中；支持浅色 / 护眼 / 深色三套桌面主题。

---

## 功能预览

### 1. 面经知识库与刷题打卡（浅色 / 深色主题）

左侧支持按 `实习 / 秋招`、`Java后端 / Agent开发`、`公司`、`发布时间段`、`阅读进度`、`收藏` 多维组合筛选与 `Ctrl + K` 快捷检索；右侧支持「刷题勾选 / 纯阅读 / Markdown 源码」一键切换。

| 浅色模式 · 交互式逐题勾选与进度追踪 | 深色模式 · 护眼夜间刷题与状态同步 |
| :---: | :---: |
| ![面经知识库浅色模式](docs/screenshots/library-light.png) | ![面经知识库深色模式](docs/screenshots/library-dark.png) |

### 2. 四级层级「八股母题」学习与背诵自测

将高频八股收束为「**战场 → 领域 → 知识单元 → 核心母题 & 破题骨架**」四级层级树：左侧支持一键点击圆点切换 `未学习 / 学习中 / 已掌握`、按状态与重点星标筛选；右侧支持**遮住因果骨架逐条口述自测**、逐题打勾、自动保存本地笔记、一键跳转库内关联真实面经以及导出带进度的 Markdown 总纲。

| 浅色模式 · 四级知识树与核心母题因果骨架 | 深色模式 · AI Agent 背诵自测遮罩与单步揭示 |
| :---: | :---: |
| ![八股母题浅色模式](docs/screenshots/master-light.png) | ![八股母题深色背诵自测模式](docs/screenshots/master-dark-recall.png) |

### 3. 时间段历史探索 & 单篇快捷收录

支持一键按 `近 3/7/14/30/90 天` 或自定义日期回溯抓取历史面经，也可随时粘贴单条牛客/小红书链接（兼容 App 分享口令）或纯文本一键清洗拆分。

![时间段探索与单篇收录](docs/screenshots/collector-range.png)

### 4. 免手动抓 Cookie 的平台连接中心

内置隔离浏览器窗口直接扫码保存会话，低频安全策略一目了然。

![平台连接中心](docs/screenshots/accounts.png)

### 5. 本机 Antigravity CLI（免 Key）引擎与订阅词管理

自动识别本机 `agy.exe` 版本与可用模型列表，无需填写第三方 API Key 即可完成文本拆分与小红书长图识图；同时保留 OpenAI 兼容 API 自由切换。

![偏好设置与 Antigravity CLI 配置](docs/screenshots/settings-agy.png)

---

## 系统架构

```mermaid
flowchart LR
  subgraph Sources["数据源（本地隔离 Chromium 会话）"]
    NC["牛客网\nSSR prefetchData + 多页检索"]
    XHS["小红书\nxsec_token 卡片 + 主进程无 CORS 拉图"]
    Manual["单链接 / 分享口令 / 纯文本"]
  end

  subgraph Core["Electron 主进程管线"]
    Sched["每日定时调度\n& 时间段回溯探索"]
    Dedup["SQLite (sql.js)\n帖子去重 / 进度持久化"]
    AI["双模 AI 清洗引擎\n本机 Antigravity CLI / OpenAI API"]
    Writer["Markdown 归档器\nYAML Frontmatter + 项目题折叠/剔除"]
  end

  subgraph Output["本地沉淀与桌面交互"]
    Vault["本地面经库 .md 文件\n兼容 Obsidian / Typora"]
    UI["React 19 桌面端\n刷题勾选 / 进度条 / 三主题"]
  end

  Sources --> Sched --> Dedup --> AI --> Writer
  Writer --> Vault
  Dedup --> UI
  Vault --> UI
```

---

## 输出效果

### 本地目录结构（一帖一文件）

默认保存在系统文档目录下的 `面经雷达知识库`（支持在设置中一键切换为三级目录或二级扁平目录）：

```text
面经雷达知识库/
├── 实习/
│   ├── Java后端/
│   │   ├── 字节跳动/
│   │   │   └── 2026-12-10_字节跳动_Java后端_一面_牛客_cc3370.md
│   │   └── 哔哩哔哩/
│   │       └── 2026-12-08_哔哩哔哩_Java后端_一面_牛客_74770f.md
│   └── Agent开发/
│       └── 哔哩哔哩/
│           └── 2026-12-10_哔哩哔哩_Agent开发_一面_牛客_92181e.md
├── 秋招/
│   ├── Java后端/
│   └── Agent开发/
│       └── 阿里巴巴/
│           └── 2026-12-10_阿里巴巴_Agent开发_一面_小红书_ecd05e.md
└── 待分类/
```

### 单篇整理后的 Markdown 示例

```markdown
---
id: "97e6abeb-302a-49f4-8923-7e87e2b33849"
category: "实习"
track: "Java后端"
secondary_tracks: ["Agent开发"]
company: "字节跳动"
role: "AI 应用开发（Java+Agent）"
round: "一面"
source: "牛客"
publish_date: "2026-12-10"
organizer: "agy-cli"
tags: ["ConcurrentHashMap", "MySQL", "MVCC", "RAG", "ReAct", "MCP", "LRU"]
---

# 字节跳动 · AI 应用开发（Java+Agent）（一面 / 实习）

> **来源**：牛客 ｜ **方向**：Java后端 + Agent开发 ｜ **日期**：2026-12-10 ｜ **八股**：5 题 ｜ **手撕/场景**：1 题 ｜ **项目题**：已隔离 2 题（文末折叠）

## 一、核心八股（仅问题清单）

### JUC并发编程
1. ConcurrentHashMap 在 JDK 1.8 中的扩容和加锁机制是什么？

### MySQL与数据库
2. MySQL InnoDB 的幻读是如何通过 MVCC 和间隙锁解决的？

### RAG工程落地（切分/检索/重排）
3. RAG 中召回不准的常见原因有哪些？如何结合 Rerank 进行优化？

### Agent核心架构与编排
4. Agent 的 ReAct 循环如何防止死循环调用工具？

### Tool Use与MCP协议
5. MCP 协议解决了什么痛点？

## 二、手撕算法与场景设计
### 手撕代码 / 算法 / SQL
- LRU 缓存（LeetCode 146）

---
<details>
<summary>原作者个人项目拷打（已隔离，共 2 题，点击展开）</summary>

- 校园外卖小程序中，为什么订单表使用雪花 ID 而不用自增 ID？
- 个人实现的定时对账脚本是如何部署的？

</details>
```

---

## 快速开始

### 环境要求

- **Node.js** `>= 20`（推荐 22 / 24）
- **Windows 10 / 11 (x64)**
- 可选：本机已安装并登录 **Antigravity CLI (`agy`)**，或准备任意 OpenAI 兼容 API Key（DeepSeek / 通义千问 / 豆包 / Gemini 等）

### 1. 克隆与安装依赖

```bash
git clone git@github.com:chauqaguno-design/interview-radar.git
cd interview-radar

# 国内网络建议指定 Electron 镜像以加速二进制下载（PowerShell）
$env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
$env:ELECTRON_BUILDER_BINARIES_MIRROR="https://npmmirror.com/mirrors/electron-builder-binaries/"
npm install
```

### 2. 开发运行与测试

```bash
# 启动桌面端热重载开发模式
npm run dev

# 类型检查与单元测试（Vitest）
npm run typecheck
npm test
```

### 3. 打包 Windows 安装包与便携版 `.exe`

```bash
npm run dist:win
```

打包完成后，会在 `release/` 目录生成：
- `面经雷达-Setup-1.0.0.exe` — Windows NSIS 安装包（支持自选目录、创建桌面/开始菜单快捷方式）
- `面经雷达-Portable-1.0.0.exe` — 免安装绿色便携版

---

## 项目结构与技术栈

```text
interview-radar/
├── assets/                     # 应用图标 (icon.png / icon.ico)
├── docs/screenshots/           # README 功能展示截图
├── scripts/                    # Electron esbuild 打包、开发启动与纯 Node 图标生成脚本
├── src/
│   ├── shared/                 # 共享类型、默认订阅词、日期范围解析、Java/Agent 词典与公司黑话表
│   ├── preload/                # contextBridge 安全 IPC 桥接
│   ├── main/
│   │   ├── ai/                 # Antigravity CLI 桥接、OpenAI 兼容客户端、Prompt 与本地规则引擎
│   │   ├── connectors/         # 牛客 SSR/API 连接器、小红书连接器、会话管理与交替采集管线
│   │   ├── scheduler/          # 每日定时调度与开机补跑器
│   │   └── storage/            # sql.js SQLite 持久化与单篇 Markdown 归档器
│   └── renderer/
│       ├── components/         # SVG 图标集、侧边栏、Markdown 阅读器、交互式刷题清单
│       ├── views/              # 面经库、采集与时段探索、平台连接、偏好设置
│       └── styles/             # 浅色 / 护眼 / 深色四层质感 Design Tokens
└── tests/                      # 覆盖日期解析、调度、SQLite、Markdown、AI 清洗与连接器的 Vitest 测试
```

| 层级 | 技术选型 | 说明 |
| :--- | :--- | :--- |
| 桌面容器 | Electron 35 | 内置隔离 Chromium 会话，免手动抓 Cookie，主进程无 CORS 拉图 |
| 前端界面 | React 19 + TypeScript + Vite 6 | 零 Emoji 统一 SVG 图标，4 层 Elevation 多主题设计系统 |
| 本地存储 | `sql.js` (WASM SQLite) + Markdown | 零原生 C++ 编译依赖，Windows 打包稳定；正文纯 `.md` 落盘 |
| AI 清洗 | Antigravity CLI (`agy`) / OpenAI API | 支持无 Key 直连本机 CLI（含读图）及主流大模型接口 |
| 测试打包 | Vitest + esbuild + electron-builder | 类型检查、单元测试与 Windows NSIS/Portable 一键出包 |

---

## 合规与使用声明

- 本项目仅限**个人学习与求职复习整理**使用，请尊重牛客网与小红书的服务条款及原创作者劳动成果，切勿用于任何商业用途或高频暴力抓取。
- 软件默认采用**每天低频拉取 1 次**与随机请求间隔，所有登录态 Cookie、数据库和 API Key 均仅保存在用户本机，不经过任何第三方中转服务器；遇到平台安全验证时会暂停并提示用户手动确认，**不内置任何验证码绕过机制**。

---

<div align="center">
<sub>Built for Java Backend &amp; AI Agent Engineering job seekers · <a href="LICENSE">MIT License</a></sub>
</div>
