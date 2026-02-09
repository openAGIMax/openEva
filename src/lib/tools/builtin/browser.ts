import { z } from "zod";
import { nanoid } from "nanoid";
import { browserSessions, type BrowserSessionInfo } from "@/lib/browser/session-manager";
import {
  isCloudflareConfigured,
  cfScreenshot,
  cfMarkdown,
  cfContent,
  cfLinks,
  cfScrape,
} from "@/lib/browser/cloudflare";
import {
  isBrowserlessConfigured,
  bqlScreenshot,
  bqlHtml,
  bqlContent,
  bqlLinks,
  bqlScrape,
} from "@/lib/browser/browserless";
import type { AgentTool, ToolResult } from "../types";

const paramsSchema = z.object({
  action: z
    .enum([
      // Phase 1: stateless (Cloudflare REST API or local fallback)
      "fetch_screenshot",
      "fetch_markdown",
      "fetch_content",
      "fetch_links",
      "fetch_scrape",
      // Phase 2: interactive session (local Playwright)
      "open",
      "navigate",
      "click",
      "type",
      "press",
      "scroll",
      "screenshot",
      "evaluate",
      "wait",
      "close",
      "list_sessions",
    ])
    .describe(
      `Action to perform.

Stateless (no session needed, fast):
- fetch_screenshot: take a one-off screenshot of a URL
- fetch_markdown: extract page content as markdown
- fetch_content: get raw HTML of a page
- fetch_links: extract all links from a page
- fetch_scrape: scrape specific CSS selectors from a page

Interactive session (opens real browser, user can watch):
- open: start a new browser session at a URL
- navigate: go to a new URL in existing session
- click: click an element by CSS selector
- type: type text into an input by CSS selector
- press: press a keyboard key (Enter, Tab, Escape, etc.)
- scroll: scroll the page up or down
- screenshot: capture current state of session
- evaluate: run JavaScript in the page
- wait: wait for a CSS selector to appear
- close: close a browser session
- list_sessions: list active sessions`,
    ),

  url: z.string().optional().describe("URL (required for open, navigate, fetch_* actions)"),
  sessionId: z
    .string()
    .optional()
    .describe("Browser session ID (required for interactive actions except open)"),
  selector: z
    .string()
    .optional()
    .describe("CSS selector (for click, type, wait, fetch_scrape)"),
  selectors: z
    .array(z.string())
    .optional()
    .describe("Multiple CSS selectors (for fetch_scrape)"),
  text: z
    .string()
    .optional()
    .describe("Text to type (for type action)"),
  key: z
    .string()
    .optional()
    .describe("Key to press (for press action, e.g. Enter, Tab, Escape, ArrowDown)"),
  pressEnter: z
    .boolean()
    .optional()
    .describe("Press Enter after typing (for type action)"),
  script: z
    .string()
    .optional()
    .describe("JavaScript code to evaluate in the page (for evaluate action)"),
  direction: z
    .enum(["up", "down"])
    .optional()
    .describe("Scroll direction (for scroll action)"),
  amount: z
    .number()
    .optional()
    .describe("Scroll amount in pixels (for scroll action, default 500)"),
  fullPage: z
    .boolean()
    .optional()
    .describe("Capture full page screenshot (for fetch_screenshot)"),
  timeout: z
    .number()
    .optional()
    .describe("Timeout in ms for wait action (default 10000)"),
});

type Params = z.infer<typeof paramsSchema>;

function sessionResult(info: BrowserSessionInfo): ToolResult {
  return {
    content: [
      {
        type: "text",
        text: `[Browser] ${info.url}\nTitle: ${info.title}\nSession: ${info.sessionId}\nScreenshot updated.`,
      },
      {
        type: "image",
        data: info.screenshot,
        mimeType: "image/jpeg",
      },
    ],
  };
}

function textResult(text: string): ToolResult {
  return { content: [{ type: "text", text }] };
}

function errorResult(msg: string): ToolResult {
  return { content: [{ type: "text", text: msg }], isError: true };
}

export const browserTool: AgentTool<Params> = {
  name: "browser",
  description: `Control a web browser. Supports two modes:

1. **Stateless fetch** (fetch_screenshot, fetch_markdown, etc.): Quick one-off operations on a URL. No session needed. Uses Browserless BQL, Cloudflare Browser Rendering, or local browser (in priority order).

2. **Interactive session** (open, navigate, click, type, etc.): Opens a real browser the user can watch. Each action captures a screenshot shown in the browser panel. Use this for multi-step workflows like logging into sites, filling forms, or navigating complex UIs.

Typical interactive workflow:
1. open a URL → get session ID
2. click / type / navigate as needed
3. screenshot to see current state
4. close when done`,

  parameters: paramsSchema,

  execute: async (params) => {
    const { action } = params;

    try {
      switch (action) {
        // ---- Phase 1: Stateless ----
        case "fetch_screenshot": {
          if (!params.url) return errorResult("Missing url");
          const screenshotOpts = { selector: params.selector, fullPage: params.fullPage };
          if (isBrowserlessConfigured()) {
            const b64 = await bqlScreenshot(params.url, screenshotOpts);
            return {
              content: [
                { type: "text", text: `Screenshot of ${params.url}` },
                { type: "image", data: b64, mimeType: "image/jpeg" },
              ],
            };
          }
          if (isCloudflareConfigured()) {
            const b64 = await cfScreenshot(params.url, screenshotOpts);
            return {
              content: [
                { type: "text", text: `Screenshot of ${params.url}` },
                { type: "image", data: b64, mimeType: "image/jpeg" },
              ],
            };
          }
          // Fallback: use local Playwright
          const sid = `_tmp_${nanoid(8)}`;
          const info = await browserSessions.open(sid, params.url);
          const result = sessionResult(info);
          await browserSessions.close(sid);
          return result;
        }

        case "fetch_markdown": {
          if (!params.url) return errorResult("Missing url");
          if (isBrowserlessConfigured()) {
            const raw = await bqlContent(params.url);
            const truncated = raw.length > 5000 ? raw.slice(0, 5000) + "\n...(truncated)" : raw;
            return textResult(truncated);
          }
          if (isCloudflareConfigured()) {
            const md = await cfMarkdown(params.url);
            const truncated = md.length > 5000 ? md.slice(0, 5000) + "\n...(truncated)" : md;
            return textResult(truncated);
          }
          // Fallback: local browser
          const sid = `_tmp_${nanoid(8)}`;
          await browserSessions.open(sid, params.url);
          const text = await browserSessions.evaluate(
            sid,
            "document.body.innerText",
          );
          await browserSessions.close(sid);
          const truncated = text.length > 5000 ? text.slice(0, 5000) + "\n...(truncated)" : text;
          return textResult(truncated);
        }

        case "fetch_content": {
          if (!params.url) return errorResult("Missing url");
          if (isBrowserlessConfigured()) {
            const html = await bqlHtml(params.url, { selector: params.selector });
            const truncated = html.length > 8000 ? html.slice(0, 8000) + "\n...(truncated)" : html;
            return textResult(truncated);
          }
          if (isCloudflareConfigured()) {
            const html = await cfContent(params.url);
            const truncated = html.length > 8000 ? html.slice(0, 8000) + "\n...(truncated)" : html;
            return textResult(truncated);
          }
          const sid = `_tmp_${nanoid(8)}`;
          await browserSessions.open(sid, params.url);
          const html = await browserSessions.evaluate(
            sid,
            "document.documentElement.outerHTML",
          );
          await browserSessions.close(sid);
          const truncated = html.length > 8000 ? html.slice(0, 8000) + "\n...(truncated)" : html;
          return textResult(truncated);
        }

        case "fetch_links": {
          if (!params.url) return errorResult("Missing url");
          if (isBrowserlessConfigured()) {
            const links = await bqlLinks(params.url);
            return textResult(
              links
                .slice(0, 50)
                .map((l) => `[${l.text}](${l.href})`)
                .join("\n"),
            );
          }
          if (isCloudflareConfigured()) {
            const links = await cfLinks(params.url);
            return textResult(
              links
                .slice(0, 50)
                .map((l) => `[${l.text}](${l.href})`)
                .join("\n"),
            );
          }
          const sid = `_tmp_${nanoid(8)}`;
          await browserSessions.open(sid, params.url);
          const links = await browserSessions.evaluate(
            sid,
            `JSON.stringify(Array.from(document.querySelectorAll('a[href]')).slice(0,50).map(a=>({href:a.href,text:a.textContent?.trim()||''})))`,
          );
          await browserSessions.close(sid);
          const parsed = JSON.parse(links) as Array<{ href: string; text: string }>;
          return textResult(
            parsed.map((l) => `[${l.text}](${l.href})`).join("\n"),
          );
        }

        case "fetch_scrape": {
          if (!params.url) return errorResult("Missing url");
          const sels = params.selectors ?? (params.selector ? [params.selector] : []);
          if (!sels.length) return errorResult("Missing selector or selectors");
          if (isBrowserlessConfigured()) {
            const data = await bqlScrape(params.url, sels);
            return textResult(JSON.stringify(data, null, 2));
          }
          if (isCloudflareConfigured()) {
            const data = await cfScrape(params.url, sels);
            return textResult(JSON.stringify(data, null, 2));
          }
          const sid = `_tmp_${nanoid(8)}`;
          await browserSessions.open(sid, params.url);
          const results: Record<string, string> = {};
          for (const sel of sels) {
            results[sel] = await browserSessions.evaluate(
              sid,
              `document.querySelector(${JSON.stringify(sel)})?.textContent?.trim() ?? "(not found)"`,
            );
          }
          await browserSessions.close(sid);
          return textResult(JSON.stringify(results, null, 2));
        }

        // ---- Phase 2: Interactive ----
        case "open": {
          if (!params.url) return errorResult("Missing url");
          const sessionId = params.sessionId || `browser_${nanoid(8)}`;
          const info = await browserSessions.open(sessionId, params.url);
          return sessionResult(info);
        }

        case "navigate": {
          if (!params.sessionId) return errorResult("Missing sessionId");
          if (!params.url) return errorResult("Missing url");
          const info = await browserSessions.navigate(params.sessionId, params.url);
          return sessionResult(info);
        }

        case "click": {
          if (!params.sessionId) return errorResult("Missing sessionId");
          if (!params.selector) return errorResult("Missing selector");
          const info = await browserSessions.click(params.sessionId, params.selector);
          return sessionResult(info);
        }

        case "type": {
          if (!params.sessionId) return errorResult("Missing sessionId");
          if (!params.selector) return errorResult("Missing selector");
          if (params.text === undefined) return errorResult("Missing text");
          const info = await browserSessions.type(
            params.sessionId,
            params.selector,
            params.text,
            { pressEnter: params.pressEnter },
          );
          return sessionResult(info);
        }

        case "press": {
          if (!params.sessionId) return errorResult("Missing sessionId");
          if (!params.key) return errorResult("Missing key");
          const info = await browserSessions.press(params.sessionId, params.key);
          return sessionResult(info);
        }

        case "scroll": {
          if (!params.sessionId) return errorResult("Missing sessionId");
          const info = await browserSessions.scroll(
            params.sessionId,
            params.direction ?? "down",
            params.amount,
          );
          return sessionResult(info);
        }

        case "screenshot": {
          if (!params.sessionId) return errorResult("Missing sessionId");
          const info = await browserSessions.screenshot(params.sessionId);
          return sessionResult(info);
        }

        case "evaluate": {
          if (!params.sessionId) return errorResult("Missing sessionId");
          if (!params.script) return errorResult("Missing script");
          const result = await browserSessions.evaluate(
            params.sessionId,
            params.script,
          );
          return textResult(result);
        }

        case "wait": {
          if (!params.sessionId) return errorResult("Missing sessionId");
          if (!params.selector) return errorResult("Missing selector");
          const info = await browserSessions.waitForSelector(
            params.sessionId,
            params.selector,
            params.timeout,
          );
          return sessionResult(info);
        }

        case "close": {
          if (!params.sessionId) return errorResult("Missing sessionId");
          await browserSessions.close(params.sessionId);
          return textResult(`Session ${params.sessionId} closed.`);
        }

        case "list_sessions": {
          const ids = browserSessions.listSessions();
          if (!ids.length) return textResult("No active browser sessions.");
          const lines = ids.map((id) => {
            const info = browserSessions.getSessionInfo(id);
            return info ? `- ${id}: ${info.url} (${info.title})` : `- ${id}`;
          });
          return textResult(`Active sessions:\n${lines.join("\n")}`);
        }

        default:
          return errorResult(`Unknown action: ${action}`);
      }
    } catch (err) {
      return errorResult(
        `Browser error: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  },

  metadata: { source: "builtin", group: "browser" },
};
