<p align="center">
  <img src="public/logo.svg" alt="openEva" width="120" />
</p>

<h1 align="center">openEva</h1>

<p align="center">
  <b>Your digital secretary, always at your service.</b><br/>
  Open-source AI Agent platform with Web UI, cloud sandbox, and persistent memory.
</p>

<p align="center">
  <a href="https://openeva.ai">Website</a> &middot;
  <a href="#quick-start">Quick Start</a> &middot;
  <a href="#features">Features</a> &middot;
  <a href="#architecture">Architecture</a> &middot;
  <a href="#roadmap">Roadmap</a>
</p>

<p align="center">
  <a href="./README_CN.md">中文文档</a>
</p>

---

## What is openEva?

openEva is a self-hosted AI agent platform that runs in your browser. It combines a polished Web UI with the power of autonomous agents — file operations, shell commands, browser automation, web search, cron jobs, and multi-agent collaboration — all in one place.

Think of it as an open-source alternative to OpenClaw, built for people who prefer a visual interface over the terminal.

**Key differences from OpenClaw:**

| | OpenClaw | openEva |
|---|---------|---------|
| Interface | CLI + messaging platforms | Web UI (browser-first) |
| Deployment | Local Node.js per-agent Gateway | Local + Cloud SaaS, single service |
| Sandbox | Local only | Local + Cloudflare cloud isolation |
| Memory | Flat files (MEMORY.md) | pgvector + full-text hybrid search |
| Multi-Agent | Separate processes + sessions_send | Unified DB + sessions-spawn |
| Target users | Terminal power users | Everyone |

---

## Features

### Agent Engine
- Configurable system prompts, model selection, temperature, max tokens
- Per-agent tool policies (allow/deny lists)
- Per-agent skill and MCP server associations
- Sub-agent spawning via `sessions-spawn` for parallel task execution
- Streaming responses with real-time tool call visualization

### 13 Built-in Tools
| Tool | Description |
|------|-------------|
| `web-search` | Search the web for information |
| `web-fetch` | Fetch and parse web content |
| `read-file` | Read files from sandbox |
| `write-file` | Write/create files |
| `grep` | Pattern search in files |
| `list-files` | Directory listing |
| `run-command` | Execute shell commands in sandbox |
| `browser` | Browser automation (Playwright) — navigate, screenshot, fill forms |
| `calculator` | Math expression evaluation |
| `image-analyze` | Analyze image content |
| `manage-cron` | Create/update/delete scheduled tasks |
| `sessions-spawn` | Launch sub-agent sessions |
| `agents-list` | List available agents |

### Skills System
- Skills defined as Markdown with YAML frontmatter
- Custom input forms (text, textarea, number, select, chips, file, image)
- Built-in skills: RAG, Data Analyst, Code Assistant, Writing Assistant, Web Researcher
- One-click install from Git repositories

### Memory System
- **Hybrid search**: vector similarity (pgvector) + full-text search
- Automatic document chunking with overlap
- Incremental indexing via content hash deduplication
- Multiple sources: file upload, URL, text, conversation history, workspace sync
- Citation tracking with file path and line numbers

### Cloud Sandbox
- **Local mode**: isolated workspace directory on your machine
- **Cloud mode**: per-user Cloudflare Workers containers
  - Persistent storage via Cloudflare R2
  - Path traversal protection
  - Bearer token authentication
  - Auto-sleep after 10 minutes of inactivity

### MCP Integration
- Full Model Context Protocol support
- Transports: stdio, SSE, streamable-http
- Auto-discovery and registration of external tools
- Connection pooling with auto-reconnection

### Privacy First
- All data stored on your own server
- No telemetry, no data collection, no third-party analytics
- Only external communication: your configured LLM API

---

## Architecture

```
┌─────────────────────────────────────────────────┐
│                   Browser                        │
│            openEva Web UI (React 19)             │
└──────────────────────┬──────────────────────────┘
                       │ HTTPS
┌──────────────────────▼──────────────────────────┐
│              Next.js 15 API Routes               │
│  ┌──────────┐ ┌──────────┐ ┌──────────────────┐ │
│  │  Agent    │ │  Memory  │ │  Tool Pipeline   │ │
│  │  Engine   │ │  System  │ │  (Built-in +MCP) │ │
│  └────┬─────┘ └────┬─────┘ └────────┬─────────┘ │
└───────┼────────────┼────────────────┼────────────┘
        │            │                │
   ┌────▼────┐  ┌────▼─────┐   ┌─────▼──────────┐
   │ LLM API │  │PostgreSQL│   │   Sandbox       │
   │Kimi     │  │pgvector  │   │┌───────────────┐│
   │Claude   │  │Drizzle   │   ││ Local FS      ││
   │GPT      │  │ORM       │   │├───────────────┤│
   └─────────┘  └──────────┘   ││ Cloudflare    ││
                               ││ Workers + R2  ││
                               │└───────────────┘│
                               └─────────────────┘
```

### Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | Next.js 15, React 19, Tailwind CSS 4, Zustand |
| Backend | Node.js 22, Drizzle ORM, PostgreSQL |
| AI | Vercel AI SDK 4, multi-model (Kimi / Claude / GPT) |
| Sandbox | Cloudflare Workers + R2 Storage |
| Browser | Playwright + Browserless |
| Protocol | Model Context Protocol (MCP) |
| Auth | NextAuth 5, JWT |

---

## Quick Start

### Prerequisites

- Node.js 22+
- pnpm 9+
- PostgreSQL 15+ (with pgvector extension for memory features)

### 1. Clone and install

```bash
git clone https://github.com/openAGIMax/openEva.git
cd openEva
pnpm install
```

### 2. Configure environment

```bash
cp .env.example .env
```

Edit `.env` with your settings:

```env
# Required
DATABASE_URL=postgresql://user:password@localhost:5432/openeva
NEXTAUTH_SECRET=your-secret-at-least-32-chars    # openssl rand -base64 32
NEXTAUTH_URL=http://localhost:3000
KIMI_API_KEY=sk-your-api-key

# Optional - Cloud sandbox
SANDBOX_WORKER_URL=https://your-worker.workers.dev
SANDBOX_API_KEY=sk-your-sandbox-key

# Optional - Browser automation
BROWSERLESS_TOKEN=your-token
BROWSERLESS_ENDPOINT=http://localhost:3000

# Optional - Invite code for registration
INVITE_CODE=
```

### 3. Initialize database

```bash
pnpm db:migrate
```

### 4. Start

```bash
pnpm dev
```

Open http://localhost:3000, complete the onboarding wizard, and Eva is ready.

### Production build

```bash
pnpm build
pnpm start
```

---

## Database Management

```bash
pnpm db:generate    # Generate migration files
pnpm db:migrate     # Run migrations
pnpm db:studio      # Open Drizzle Studio (DB browser)
```

---

## Project Structure

```
openEva/
├── src/
│   ├── app/                    # Next.js App Router
│   │   ├── (dashboard)/        # Authenticated pages
│   │   │   ├── chat/           # Chat interface
│   │   │   ├── agents/         # Agent management
│   │   │   ├── memory/         # Memory browser
│   │   │   ├── skills/         # Skills management
│   │   │   ├── tools/          # Tool registry
│   │   │   ├── mcp/            # MCP server management
│   │   │   ├── files/          # File browser
│   │   │   ├── cron/           # Cron job management
│   │   │   └── settings/       # User settings
│   │   └── api/                # API routes
│   ├── components/             # React components
│   │   ├── chat/               # Chat UI components
│   │   ├── home/               # Dashboard components
│   │   ├── layout/             # Layout (sidebar, etc.)
│   │   └── ui/                 # Base UI components
│   └── lib/
│       ├── agent/              # Agent engine & system prompt
│       ├── memory/             # Memory system (search, embeddings, chunking)
│       ├── sandbox/            # Sandbox providers (local + Cloudflare)
│       ├── browser/            # Browser automation
│       ├── mcp/                # MCP client & transport
│       ├── tools/              # Tool definitions & pipeline
│       │   └── builtin/        # 13 built-in tools
│       ├── db/                 # Database schema & queries
│       └── storage/            # File storage abstraction
├── sandbox-worker/             # Cloudflare Worker (sandbox API)
├── skills/                     # Installed skills
├── knowledge/                  # Knowledge base files
├── SOUL.md                     # Eva personality definition
├── IDENTITY.md                 # Bot identity & branding
├── AGENTS.md                   # Agent behavior guidelines
├── TOOLS.md                    # Tool usage documentation
├── USER.md                     # User profile & preferences
└── MEMORY.md                   # Project memory & decisions
```

---

## Configuration Files

openEva uses Markdown-based configuration files in the project root that are injected into the agent's system prompt:

| File | Purpose |
|------|---------|
| `SOUL.md` | Agent personality, communication style, boundaries |
| `IDENTITY.md` | Bot name, tagline, avatar, platform info |
| `AGENTS.md` | Behavior guidelines, tool usage rules, workflow patterns |
| `TOOLS.md` | Tool documentation and usage principles |
| `USER.md` | User profile, preferences, work style |
| `MEMORY.md` | Project context, architecture decisions, learnings |

---

## Roadmap

- [ ] Community skill marketplace
- [ ] Mobile-responsive UI
- [ ] Voice interaction
- [ ] Team collaboration (multi-user workspaces)
- [ ] Plugin ecosystem (richer MCP integrations)
- [ ] i18n (multi-language interface)

---

## Contributing

Contributions are welcome — code, skills, docs, or ideas.

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

---

## License

MIT

---

<p align="center">
  <b>openEva — Polite. Efficient. Always on guard.</b><br/>
  <a href="https://openeva.ai">openeva.ai</a> &middot;
  <a href="https://github.com/openAGIMax/openEva">GitHub</a>
</p>
