<p align="center">
  <img src="public/logo.svg" alt="openEva" width="120" />
</p>

<h1 align="center">openEva</h1>

<p align="center">
  <b>你的 24 小时数字秘书，永远待命。</b><br/>
  开源 AI Agent 平台 —— Web UI、云端沙箱、持久化记忆，开箱即用。
</p>

<p align="center">
  <a href="https://openeva.ai">官网</a> &middot;
  <a href="#快速开始">快速开始</a> &middot;
  <a href="#核心功能">功能</a> &middot;
  <a href="#系统架构">架构</a> &middot;
  <a href="#路线图">路线图</a>
</p>

<p align="center">
  <a href="./README.md">English</a>
</p>

---

## openEva 是什么？

openEva 是一个自托管的 AI Agent 平台，打开浏览器就能用。它把自主 Agent 的全部能力 —— 文件操作、Shell 命令、浏览器自动化、网络搜索、定时任务、多智能体协作 —— 整合在一个精心设计的 Web 界面中。

可以理解为一个面向普通用户的开源 OpenClaw 替代方案：**同样强大，但不需要命令行。**

### 与 OpenClaw 的对比

| 维度 | OpenClaw | openEva |
|------|----------|---------|
| **交互方式** | CLI + 消息平台路由（WhatsApp/Discord 等） | Web UI，打开浏览器即用 |
| **部署方式** | 本地 Node.js，每个 Agent 一个 Gateway | 本地 + 云端 SaaS，一套服务管理所有 Agent |
| **沙箱系统** | 本地沙箱 | 本地 + Cloudflare 云端隔离沙箱 |
| **记忆系统** | MEMORY.md 文件 + memory_search | pgvector 向量检索 + 全文搜索，混合架构 |
| **多 Agent** | 多 Gateway 进程 + sessions_send | 统一数据库 + sessions-spawn 自动派生 |
| **面向用户** | 终端重度用户 | 所有人 |

---

## 核心功能

### Agent 引擎
- 可配置的系统提示词、模型选择、温度、最大 Token 数
- 每个 Agent 独立的工具权限策略（白名单 / 黑名单）
- 每个 Agent 独立的技能装载和 MCP 服务器关联
- 通过 `sessions-spawn` 派生子 Agent，并行执行复杂任务
- 流式响应 + 实时工具调用可视化

### 13 项内置工具

| 工具 | 功能 |
|------|------|
| `web-search` | 搜索互联网 |
| `web-fetch` | 抓取和解析网页内容 |
| `read-file` | 读取沙箱中的文件 |
| `write-file` | 写入 / 创建文件 |
| `grep` | 按模式搜索文件内容 |
| `list-files` | 列出目录内容 |
| `run-command` | 在沙箱中执行 Shell 命令 |
| `browser` | 浏览器自动化（Playwright）—— 导航、截图、填表 |
| `calculator` | 数学表达式计算 |
| `image-analyze` | 分析图片内容 |
| `manage-cron` | 创建 / 管理定时任务 |
| `sessions-spawn` | 派生子 Agent 会话 |
| `agents-list` | 列出可用的 Agent |

### 技能系统
- 技能以 Markdown + YAML frontmatter 定义
- 支持自定义输入表单（文本、下拉、文件上传、图片等）
- 内置技能：知识库检索、数据分析、代码助手、写作助手、网络研究员
- 支持从 Git 仓库一键安装

### 记忆系统
- **混合检索**：向量相似度（pgvector）+ 全文搜索（FTS）
- 自动文档分块与向量化
- 增量索引，内容哈希去重，不重复处理
- 多来源支持：文件上传、URL、文本、对话历史、工作区同步
- 引用追踪：精确到文件路径和行号

### 云端沙箱
- **本地模式**：隔离的工作区目录，完全离线可用
- **云端模式**：基于 Cloudflare Workers 的 Per-User 隔离容器
  - 文件通过 Cloudflare R2 持久化存储
  - 路径遍历防护
  - Bearer Token 鉴权
  - 10 分钟无活动自动休眠

### MCP 协议集成
- 完整支持 Model Context Protocol
- 三种传输方式：stdio、SSE、streamable-http
- 自动发现和注册外部工具
- 连接池 + 自动重连

### 隐私优先
- 所有数据存储在你自己的服务器上
- 无遥测、无数据收集、无第三方分析
- 唯一的外部通信：你配置的 LLM API

---

## 系统架构

```
┌─────────────────────────────────────────────────┐
│                    浏览器                         │
│            openEva Web UI (React 19)             │
└──────────────────────┬──────────────────────────┘
                       │ HTTPS
┌──────────────────────▼──────────────────────────┐
│              Next.js 15 API Routes               │
│  ┌──────────┐ ┌──────────┐ ┌──────────────────┐ │
│  │  Agent   │ │   记忆   │ │    工具管线      │ │
│  │   引擎   │ │   系统   │ │ (内置 + MCP)     │ │
│  └────┬─────┘ └────┬─────┘ └────────┬─────────┘ │
└───────┼────────────┼────────────────┼────────────┘
        │            │                │
   ┌────▼────┐  ┌────▼─────┐   ┌─────▼──────────┐
   │ LLM API │  │PostgreSQL│   │     沙箱        │
   │  Kimi   │  │ pgvector │   │┌───────────────┐│
   │ Claude  │  │ Drizzle  │   ││  本地文件系统  ││
   │  GPT    │  │  ORM     │   │├───────────────┤│
   └─────────┘  └──────────┘   ││  Cloudflare   ││
                               ││ Workers + R2  ││
                               │└───────────────┘│
                               └─────────────────┘
```

### 技术栈

| 层级 | 技术 |
|------|------|
| 前端 | Next.js 15、React 19、Tailwind CSS 4、Zustand |
| 后端 | Node.js 22、Drizzle ORM、PostgreSQL |
| AI | Vercel AI SDK 4，多模型支持（Kimi / Claude / GPT） |
| 沙箱 | Cloudflare Workers + R2 Storage |
| 浏览器 | Playwright + Browserless |
| 协议 | Model Context Protocol (MCP) |
| 认证 | NextAuth 5、JWT |

---

## 快速开始

### 环境要求

- Node.js 22+
- pnpm 9+
- PostgreSQL 15+（记忆功能需要 pgvector 扩展）

### 1. 克隆并安装

```bash
git clone https://github.com/openAGIMax/openEva.git
cd openEva
pnpm install
```

### 2. 配置环境变量

```bash
cp .env.example .env
```

编辑 `.env`：

```env
# 必填
DATABASE_URL=postgresql://user:password@localhost:5432/openeva
NEXTAUTH_SECRET=至少32位的密钥    # 可用 openssl rand -base64 32 生成
NEXTAUTH_URL=http://localhost:3000
KIMI_API_KEY=sk-your-api-key

# 可选 - 云端沙箱
SANDBOX_WORKER_URL=https://your-worker.workers.dev
SANDBOX_API_KEY=sk-your-sandbox-key

# 可选 - 浏览器自动化
BROWSERLESS_TOKEN=your-token
BROWSERLESS_ENDPOINT=http://localhost:3000

# 可选 - 注册邀请码（留空则开放注册）
INVITE_CODE=
```

### 3. 初始化数据库

```bash
pnpm db:migrate
```

### 4. 启动

```bash
pnpm dev
```

打开 http://localhost:3000 ，完成引导向导，Eva 即刻上线。

### 生产环境部署

```bash
pnpm build
pnpm start
```

---

## 数据库管理

```bash
pnpm db:generate    # 生成迁移文件
pnpm db:migrate     # 执行迁移
pnpm db:studio      # 打开 Drizzle Studio（可视化数据库浏览器）
```

---

## 项目结构

```
openEva/
├── src/
│   ├── app/                    # Next.js App Router
│   │   ├── (dashboard)/        # 需要登录的页面
│   │   │   ├── chat/           # 对话界面
│   │   │   ├── agents/         # Agent 管理
│   │   │   ├── memory/         # 记忆浏览
│   │   │   ├── skills/         # 技能管理
│   │   │   ├── tools/          # 工具注册
│   │   │   ├── mcp/            # MCP 服务器管理
│   │   │   ├── files/          # 文件浏览器
│   │   │   ├── cron/           # 定时任务管理
│   │   │   └── settings/       # 用户设置
│   │   └── api/                # API 路由
│   ├── components/             # React 组件
│   │   ├── chat/               # 对话 UI 组件
│   │   ├── home/               # 仪表盘组件
│   │   ├── layout/             # 布局（侧边栏等）
│   │   └── ui/                 # 基础 UI 组件
│   └── lib/
│       ├── agent/              # Agent 引擎 & 系统提示词构建
│       ├── memory/             # 记忆系统（检索、向量化、分块）
│       ├── sandbox/            # 沙箱（本地 + Cloudflare）
│       ├── browser/            # 浏览器自动化
│       ├── mcp/                # MCP 客户端 & 传输层
│       ├── tools/              # 工具定义 & 管线
│       │   └── builtin/        # 13 项内置工具
│       ├── db/                 # 数据库 Schema & 查询
│       └── storage/            # 文件存储抽象
├── sandbox-worker/             # Cloudflare Worker（沙箱 API）
├── skills/                     # 已安装的技能
├── knowledge/                  # 知识库文件
├── SOUL.md                     # Eva 人格定义
├── IDENTITY.md                 # 身份与品牌信息
├── AGENTS.md                   # Agent 行为准则
├── TOOLS.md                    # 工具使用文档
├── USER.md                     # 用户画像与偏好
└── MEMORY.md                   # 项目记忆与决策记录
```

---

## 配置文件说明

openEva 使用项目根目录下的 Markdown 文件作为配置，这些文件会被注入到 Agent 的系统提示词中：

| 文件 | 用途 |
|------|------|
| `SOUL.md` | Agent 人格、沟通风格、行为边界 |
| `IDENTITY.md` | 名称、标语、头像、平台信息 |
| `AGENTS.md` | 行为准则、工具使用规范、工作流模式 |
| `TOOLS.md` | 工具文档与使用原则 |
| `USER.md` | 用户画像、偏好、工作风格 |
| `MEMORY.md` | 项目上下文、架构决策、经验教训 |

---

## 路线图

- [ ] 社区技能市场 —— 一键安装社区贡献的技能包
- [ ] 移动端适配 —— 手机上也能随时呼叫 Eva
- [ ] 语音交互 —— 用语音和 Eva 对话
- [ ] 团队协作 —— 多用户共享工作区和 Agent
- [ ] 插件生态 —— 更丰富的 MCP 工具集成
- [ ] 国际化 —— 多语言界面支持

---

## 参与贡献

欢迎任何形式的贡献 —— 代码、技能、文档、创意。

1. Fork 本仓库
2. 创建分支 (`git checkout -b feature/your-feature`)
3. 提交更改
4. 推送分支 (`git push origin feature/your-feature`)
5. 提交 Pull Request

---

## 许可证

MIT

---

<p align="center">
  <b>openEva — Your digital secretary, always at your service.</b><br/>
  <a href="https://openeva.ai">openeva.ai</a> &middot;
  <a href="https://github.com/openAGIMax/openEva">GitHub</a>
</p>
