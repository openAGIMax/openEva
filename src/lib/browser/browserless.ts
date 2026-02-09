/**
 * Browserless BrowserQL API client.
 * Used for stateless operations (screenshot, html, text, links, scrape)
 * via GraphQL mutations to the BrowserQL endpoint.
 */

const DEFAULT_ENDPOINT = "https://production-sfo.browserless.io";
const REQUEST_TIMEOUT_MS = 30_000; // 30s timeout for all BQL requests
const GOTO_TIMEOUT_MS = 15_000;    // 15s timeout for page navigation

function getConfig() {
  const token = process.env.BROWSERLESS_TOKEN;
  if (!token) return null;
  const endpoint = process.env.BROWSERLESS_ENDPOINT || DEFAULT_ENDPOINT;
  return { token, endpoint };
}

export function isBrowserlessConfigured(): boolean {
  return !!getConfig();
}

/** Get the WebSocket endpoint for interactive sessions */
export function getBrowserlessWsEndpoint(): string | null {
  const config = getConfig();
  if (!config) return null;
  const wsBase = config.endpoint
    .replace(/^https:\/\//, "wss://")
    .replace(/^http:\/\//, "ws://");
  return `${wsBase}?token=${config.token}`;
}

async function bqlFetch(query: string): Promise<unknown> {
  const config = getConfig();
  if (!config) throw new Error("Browserless not configured (BROWSERLESS_TOKEN)");

  const url = `${config.endpoint}/chromium/bql?token=${config.token}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Browserless API error (${res.status}): ${text}`);
  }

  return res.json();
}

/** Take a screenshot of a URL. Returns base64 JPEG. */
export async function bqlScreenshot(
  url: string,
  options?: { selector?: string; fullPage?: boolean },
): Promise<string> {
  const selectorArg = options?.selector
    ? `, selector: "${options.selector}"`
    : "";
  const fullPageArg = options?.fullPage ? ", fullPage: true" : "";

  const query = `
    mutation Screenshot {
      goto(url: "${url}", waitUntil: load, timeout: ${GOTO_TIMEOUT_MS}) {
        status
      }
      screenshot(type: jpeg, quality: 70${fullPageArg}${selectorArg}) {
        base64
      }
    }
  `;

  const result = (await bqlFetch(query)) as {
    data?: { screenshot?: { base64?: string } };
  };

  const b64 = result.data?.screenshot?.base64;
  if (!b64) throw new Error("Browserless screenshot returned no data");
  return b64;
}

/** Get HTML content from a URL, optionally filtered by selector. */
export async function bqlHtml(
  url: string,
  options?: { selector?: string; clean?: boolean },
): Promise<string> {
  const selectorArg = options?.selector
    ? `(selector: "${options.selector}")`
    : "";

  const query = `
    mutation Html {
      goto(url: "${url}", waitUntil: load, timeout: ${GOTO_TIMEOUT_MS}) {
        status
      }
      html${selectorArg} {
        html
      }
    }
  `;

  const result = (await bqlFetch(query)) as {
    data?: { html?: { html?: string } };
  };

  return result.data?.html?.html ?? "";
}

/** Get text content from a URL. */
export async function bqlContent(url: string): Promise<string> {
  const query = `
    mutation Text {
      goto(url: "${url}", waitUntil: load, timeout: ${GOTO_TIMEOUT_MS}) {
        status
      }
      text {
        text
      }
    }
  `;

  const result = (await bqlFetch(query)) as {
    data?: { text?: { text?: string } };
  };

  return result.data?.text?.text ?? "";
}

/** Extract links from a URL. */
export async function bqlLinks(
  url: string,
): Promise<Array<{ href: string; text: string }>> {
  const query = `
    mutation Links {
      goto(url: "${url}", waitUntil: load, timeout: ${GOTO_TIMEOUT_MS}) {
        status
      }
      html {
        html
      }
    }
  `;

  const result = (await bqlFetch(query)) as {
    data?: { html?: { html?: string } };
  };

  const html = result.data?.html?.html ?? "";

  // Parse links from HTML using regex (server-side, no DOM available)
  const linkRegex = /<a\s[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  const links: Array<{ href: string; text: string }> = [];
  let match;
  while ((match = linkRegex.exec(html)) !== null) {
    const href = match[1];
    const text = match[2].replace(/<[^>]*>/g, "").trim();
    if (href && !href.startsWith("#") && !href.startsWith("javascript:")) {
      links.push({ href, text });
    }
  }

  return links;
}

/** Scrape specific CSS selectors from a URL. */
export async function bqlScrape(
  url: string,
  selectors: string[],
): Promise<Record<string, string>> {
  // Build individual html queries for each selector
  const selectorQueries = selectors
    .map(
      (sel, i) => `el${i}: html(selector: "${sel}") { html }`,
    )
    .join("\n      ");

  const query = `
    mutation Scrape {
      goto(url: "${url}", waitUntil: load, timeout: ${GOTO_TIMEOUT_MS}) {
        status
      }
      ${selectorQueries}
    }
  `;

  const result = (await bqlFetch(query)) as {
    data?: Record<string, { html?: string } | undefined>;
  };

  const output: Record<string, string> = {};
  selectors.forEach((sel, i) => {
    const entry = result.data?.[`el${i}`];
    output[sel] = entry?.html ?? "(not found)";
  });

  return output;
}
