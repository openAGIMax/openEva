import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";
import { getBrowserlessWsEndpoint } from "./browserless";

export type BrowserSessionInfo = {
  sessionId: string;
  url: string;
  title: string;
  /** base64 encoded JPEG screenshot */
  screenshot: string;
};

type SessionEntry = {
  context: BrowserContext;
  page: Page;
  lastScreenshot: string; // base64
  url: string;
  title: string;
  lastUsed: number;
};

const SESSION_IDLE_MS = 5 * 60 * 1000; // 5 minutes
const SCREENSHOT_OPTS = {
  type: "jpeg" as const,
  quality: 70,
};

/**
 * Singleton manager for interactive Playwright browser sessions.
 * Each session has its own BrowserContext and Page.
 */
class BrowserSessionManager {
  private static instance: BrowserSessionManager;
  private browser: Browser | null = null;
  private sessions = new Map<string, SessionEntry>();
  private cleanupTimer: ReturnType<typeof setInterval> | null = null;

  static getInstance(): BrowserSessionManager {
    if (!BrowserSessionManager.instance) {
      BrowserSessionManager.instance = new BrowserSessionManager();
    }
    return BrowserSessionManager.instance;
  }

  /**
   * Connect to a browser. Priority:
   * 1. BROWSER_WS_ENDPOINT — user-defined remote browser via WebSocket
   * 2. BROWSERLESS_TOKEN — Browserless via CDP WebSocket
   * 3. CHROMIUM_PATH — local Chromium binary
   * 4. Default — playwright-core tries to find system Chromium
   */
  private async ensureBrowser(): Promise<Browser> {
    if (this.browser?.isConnected()) return this.browser;

    const wsEndpoint = process.env.BROWSER_WS_ENDPOINT;
    const browserlessWs = getBrowserlessWsEndpoint();

    if (wsEndpoint) {
      console.log(`[browser] Connecting to remote browser: ${wsEndpoint}`);
      this.browser = await chromium.connect(wsEndpoint);
    } else if (browserlessWs) {
      console.log(`[browser] Connecting to Browserless via CDP`);
      this.browser = await chromium.connectOverCDP(browserlessWs);
    } else {
      const executablePath =
        process.env.CHROMIUM_PATH ||
        process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
        undefined;

      console.log(
        `[browser] Launching local browser${executablePath ? `: ${executablePath}` : ""}`,
      );
      this.browser = await chromium.launch({
        headless: true,
        executablePath,
        args: [
          "--no-sandbox",
          "--disable-setuid-sandbox",
          "--disable-dev-shm-usage",
          "--disable-gpu",
        ],
      });
    }

    // Start cleanup timer
    if (!this.cleanupTimer) {
      this.cleanupTimer = setInterval(() => this.cleanupIdle(), 60_000);
    }

    return this.browser;
  }

  private async captureState(
    sessionId: string,
    entry: SessionEntry,
  ): Promise<BrowserSessionInfo> {
    const buffer = await entry.page.screenshot(SCREENSHOT_OPTS);
    const screenshot = buffer.toString("base64");
    entry.lastScreenshot = screenshot;
    entry.url = entry.page.url();
    entry.title = await entry.page.title();
    entry.lastUsed = Date.now();

    return {
      sessionId,
      url: entry.url,
      title: entry.title,
      screenshot,
    };
  }

  async open(
    sessionId: string,
    url: string,
    viewport?: { width: number; height: number },
  ): Promise<BrowserSessionInfo> {
    // Close existing session if any
    if (this.sessions.has(sessionId)) {
      await this.close(sessionId);
    }

    const browser = await this.ensureBrowser();
    const context = await browser.newContext({
      viewport: viewport ?? { width: 1280, height: 720 },
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    });
    const page = await context.newPage();

    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30_000 });

    const entry: SessionEntry = {
      context,
      page,
      lastScreenshot: "",
      url: page.url(),
      title: await page.title(),
      lastUsed: Date.now(),
    };

    this.sessions.set(sessionId, entry);
    return this.captureState(sessionId, entry);
  }

  async navigate(sessionId: string, url: string): Promise<BrowserSessionInfo> {
    const entry = this.getSession(sessionId);
    await entry.page.goto(url, {
      waitUntil: "domcontentloaded",
      timeout: 30_000,
    });
    return this.captureState(sessionId, entry);
  }

  async click(
    sessionId: string,
    selector: string,
  ): Promise<BrowserSessionInfo> {
    const entry = this.getSession(sessionId);
    await entry.page.click(selector, { timeout: 10_000 });
    // Wait a bit for any navigation/rendering
    await entry.page.waitForTimeout(500);
    return this.captureState(sessionId, entry);
  }

  async type(
    sessionId: string,
    selector: string,
    text: string,
    options?: { pressEnter?: boolean },
  ): Promise<BrowserSessionInfo> {
    const entry = this.getSession(sessionId);
    await entry.page.fill(selector, text, { timeout: 10_000 });
    if (options?.pressEnter) {
      await entry.page.press(selector, "Enter");
      await entry.page.waitForTimeout(500);
    }
    return this.captureState(sessionId, entry);
  }

  async press(
    sessionId: string,
    key: string,
  ): Promise<BrowserSessionInfo> {
    const entry = this.getSession(sessionId);
    await entry.page.keyboard.press(key);
    await entry.page.waitForTimeout(300);
    return this.captureState(sessionId, entry);
  }

  async scroll(
    sessionId: string,
    direction: "up" | "down",
    amount?: number,
  ): Promise<BrowserSessionInfo> {
    const entry = this.getSession(sessionId);
    const delta = (amount ?? 500) * (direction === "up" ? -1 : 1);
    await entry.page.mouse.wheel(0, delta);
    await entry.page.waitForTimeout(300);
    return this.captureState(sessionId, entry);
  }

  async screenshot(sessionId: string): Promise<BrowserSessionInfo> {
    const entry = this.getSession(sessionId);
    return this.captureState(sessionId, entry);
  }

  async evaluate(sessionId: string, script: string): Promise<string> {
    const entry = this.getSession(sessionId);
    entry.lastUsed = Date.now();
    const result = await entry.page.evaluate(script);
    return typeof result === "string" ? result : JSON.stringify(result);
  }

  async waitForSelector(
    sessionId: string,
    selector: string,
    timeout?: number,
  ): Promise<BrowserSessionInfo> {
    const entry = this.getSession(sessionId);
    await entry.page.waitForSelector(selector, {
      timeout: timeout ?? 10_000,
    });
    return this.captureState(sessionId, entry);
  }

  async close(sessionId: string): Promise<void> {
    const entry = this.sessions.get(sessionId);
    if (!entry) return;
    try {
      await entry.context.close();
    } catch {
      // ignore
    }
    this.sessions.delete(sessionId);
  }

  getLastScreenshot(sessionId: string): string | null {
    return this.sessions.get(sessionId)?.lastScreenshot ?? null;
  }

  getSessionInfo(sessionId: string): { url: string; title: string } | null {
    const entry = this.sessions.get(sessionId);
    if (!entry) return null;
    return { url: entry.url, title: entry.title };
  }

  listSessions(): string[] {
    return Array.from(this.sessions.keys());
  }

  private getSession(sessionId: string): SessionEntry {
    const entry = this.sessions.get(sessionId);
    if (!entry) throw new Error(`Browser session "${sessionId}" not found`);
    return entry;
  }

  private async cleanupIdle(): Promise<void> {
    const now = Date.now();
    for (const [id, entry] of this.sessions) {
      if (now - entry.lastUsed > SESSION_IDLE_MS) {
        console.log(`[browser] Closing idle session: ${id}`);
        await this.close(id);
      }
    }
    // If no sessions left, close browser
    if (this.sessions.size === 0 && this.browser) {
      try {
        await this.browser.close();
      } catch {
        // ignore
      }
      this.browser = null;
    }
  }

  async shutdown(): Promise<void> {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
    for (const id of this.sessions.keys()) {
      await this.close(id);
    }
    if (this.browser) {
      try {
        await this.browser.close();
      } catch {
        // ignore
      }
      this.browser = null;
    }
  }
}

export const browserSessions = BrowserSessionManager.getInstance();
