# Memory

## Project Info

- **Project**: My Agent — a self-hosted AI agent platform
- **Stack**: Next.js 15 (App Router) + TypeScript + Drizzle ORM + better-sqlite3 + Tailwind CSS v4
- **AI Provider**: Kimi Code API (Anthropic-compatible, base URL: api.kimi.com/coding/v1)
- **Model**: kimi-for-coding

## Architecture Decisions

- Chat uses SSE streaming (custom ReadableStream, not AI SDK's built-in streaming)
- Skills are directory-based (skills/<name>/SKILL.md), not DB-stored
- Tools are bridged via AgentTool → bridgeToolsToAiSdk → AI SDK CoreTool
- MCP clients use @modelcontextprotocol/sdk v1.26.0
- System prompt follows OpenClaw's modular section pattern (Identity, Safety, Tooling, Skills, Memory, Context, Runtime)

## User Preferences

- Prefers Chinese for conversation, English for code/comments
- Likes concise output, no unnecessary explanations
- Values working code over perfect code
