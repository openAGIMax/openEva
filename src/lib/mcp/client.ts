import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { AgentTool } from "@/lib/tools/types";
import { z } from "zod";
import { db } from "@/db";
import { mcpServers } from "@/db/schema";
import { eq, inArray } from "drizzle-orm";

type McpConnection = {
  client: Client;
  serverId: string;
  serverName: string;
};

const MAX_RECONNECT_ATTEMPTS = 2;

export class McpClientManager {
  private static connections = new Map<string, McpConnection>();

  private static createTransport(serverConfig: typeof mcpServers.$inferSelect) {
    switch (serverConfig.transport) {
      case "stdio":
        if (!serverConfig.command) {
          throw new Error("stdio transport requires 'command'");
        }
        return new StdioClientTransport({
          command: serverConfig.command,
          args: serverConfig.args ?? [],
          env: serverConfig.env ?? undefined,
        });

      case "sse":
        if (!serverConfig.url) {
          throw new Error("SSE transport requires 'url'");
        }
        return new SSEClientTransport(new URL(serverConfig.url), {
          requestInit: serverConfig.headers
            ? { headers: serverConfig.headers }
            : undefined,
        });

      case "streamable-http":
        if (!serverConfig.url) {
          throw new Error("streamable-http transport requires 'url'");
        }
        return new StreamableHTTPClientTransport(
          new URL(serverConfig.url),
          {
            requestInit: serverConfig.headers
              ? { headers: serverConfig.headers }
              : undefined,
          },
        );

      default:
        throw new Error(`Unknown transport: ${serverConfig.transport}`);
    }
  }

  static async connect(
    serverConfig: typeof mcpServers.$inferSelect,
  ): Promise<McpConnection> {
    if (this.connections.has(serverConfig.id)) {
      return this.connections.get(serverConfig.id)!;
    }

    const transport = this.createTransport(serverConfig);

    const client = new Client({
      name: "agent-system",
      version: "1.0.0",
    });

    await client.connect(transport);

    await db.update(mcpServers)
      .set({ status: "connected", lastError: null })
      .where(eq(mcpServers.id, serverConfig.id));

    const conn: McpConnection = {
      client,
      serverId: serverConfig.id,
      serverName: serverConfig.name,
    };
    this.connections.set(serverConfig.id, conn);
    return conn;
  }

  /**
   * Check if a cached connection is healthy by pinging listTools.
   * If unhealthy, remove it and reconnect.
   */
  private static async ensureConnected(
    serverConfig: typeof mcpServers.$inferSelect,
  ): Promise<McpConnection> {
    const existing = this.connections.get(serverConfig.id);
    if (existing) {
      try {
        // Lightweight health check
        await existing.client.listTools();
        return existing;
      } catch {
        // Connection is stale, remove and reconnect
        this.connections.delete(serverConfig.id);
      }
    }

    // Try to connect with retries
    let lastError: unknown;
    for (let attempt = 0; attempt <= MAX_RECONNECT_ATTEMPTS; attempt++) {
      try {
        return await this.connect(serverConfig);
      } catch (err) {
        lastError = err;
        if (attempt < MAX_RECONNECT_ATTEMPTS) {
          // Brief delay before retry
          await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
        }
      }
    }

    throw lastError;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  static async resolveTools(serverIds: string[]): Promise<AgentTool<any>[]> {
    if (!serverIds.length) return [];

    const servers = await db
      .select()
      .from(mcpServers)
      .where(inArray(mcpServers.id, serverIds));

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const tools: AgentTool<any>[] = [];

    for (const server of servers) {
      if (!server.enabled) continue;

      try {
        const conn = await this.ensureConnected(server);
        const { tools: mcpTools } = await conn.client.listTools();

        for (const mcpTool of mcpTools) {
          tools.push({
            name: `mcp_${conn.serverName}_${mcpTool.name}`,
            description: mcpTool.description ?? mcpTool.name,
            parameters: z.any(),
            execute: async (params) => {
              // Use ensureConnected for tool execution too, in case
              // connection dropped between resolve and execute
              let activeConn = this.connections.get(server.id);
              if (!activeConn) {
                activeConn = await this.ensureConnected(server);
              }

              const result = await activeConn.client.callTool({
                name: mcpTool.name,
                arguments: params as Record<string, unknown>,
              });

              return {
                content: (
                  result.content as Array<{
                    type: string;
                    text?: string;
                    data?: string;
                    mimeType?: string;
                  }>
                ).map((block) => {
                  if (block.type === "text") {
                    return { type: "text" as const, text: block.text ?? "" };
                  }
                  if (block.type === "image") {
                    return {
                      type: "image" as const,
                      data: block.data ?? "",
                      mimeType: block.mimeType ?? "image/png",
                    };
                  }
                  return {
                    type: "text" as const,
                    text: JSON.stringify(block),
                  };
                }),
                isError: (result.isError as boolean) ?? false,
              };
            },
            metadata: { source: "mcp", group: conn.serverName },
          });
        }
      } catch (err) {
        console.error(`[mcp] Failed to connect: ${server.name}:`, err);

        await db.update(mcpServers)
          .set({
            status: "error",
            lastError: err instanceof Error ? err.message : String(err),
          })
          .where(eq(mcpServers.id, server.id));
      }
    }

    return tools;
  }

  static async listServerTools(
    serverId: string,
  ): Promise<{ name: string; description: string }[]> {
    const conn = this.connections.get(serverId);
    if (!conn) return [];

    const { tools } = await conn.client.listTools();
    return tools.map((t) => ({
      name: t.name,
      description: t.description ?? "",
    }));
  }

  static async disconnect(serverId: string) {
    const conn = this.connections.get(serverId);
    if (conn) {
      try {
        await conn.client.close();
      } catch {
        // Ignore close errors
      }
      this.connections.delete(serverId);

      await db.update(mcpServers)
        .set({ status: "disconnected" })
        .where(eq(mcpServers.id, serverId));
    }
  }

  static async disconnectAll() {
    for (const [id] of this.connections) {
      await this.disconnect(id);
    }
  }
}
