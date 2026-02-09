/**
 * Cloudflare Browser Rendering REST API client.
 * Used for stateless operations (screenshot, markdown, scrape, etc.)
 * without needing an interactive session.
 */

const CF_BASE = "https://api.cloudflare.com/client/v4/accounts";

function getConfig() {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const apiToken = process.env.CLOUDFLARE_API_TOKEN;
  if (!accountId || !apiToken) return null;
  return { accountId, apiToken };
}

export function isCloudflareConfigured(): boolean {
  return !!getConfig();
}

async function cfFetch(
  endpoint: string,
  body: Record<string, unknown>,
  responseType: "json" | "binary" = "json",
): Promise<unknown> {
  const config = getConfig();
  if (!config) throw new Error("Cloudflare not configured (CLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_API_TOKEN)");

  const url = `${CF_BASE}/${config.accountId}/browser-rendering${endpoint}`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.apiToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Cloudflare API error (${res.status}): ${text}`);
  }

  if (responseType === "binary") {
    const buffer = Buffer.from(await res.arrayBuffer());
    return buffer.toString("base64");
  }
  return res.json();
}

/** Take a screenshot of a URL. Returns base64 JPEG. */
export async function cfScreenshot(
  url: string,
  options?: { selector?: string; fullPage?: boolean },
): Promise<string> {
  const body: Record<string, unknown> = {
    url,
    screenshotOptions: {
      type: "jpeg",
      quality: 70,
      fullPage: options?.fullPage ?? false,
    },
    gotoOptions: { waitUntil: "networkidle0" },
  };
  if (options?.selector) body.selector = options.selector;

  return (await cfFetch("/screenshot", body, "binary")) as string;
}

/** Extract markdown from a URL. */
export async function cfMarkdown(url: string): Promise<string> {
  const result = (await cfFetch("/markdown", {
    url,
    gotoOptions: { waitUntil: "networkidle0" },
  })) as { text?: string; markdown?: string };
  return result.markdown ?? result.text ?? "";
}

/** Get HTML content from a URL. */
export async function cfContent(url: string): Promise<string> {
  const result = (await cfFetch("/content", {
    url,
    gotoOptions: { waitUntil: "networkidle0" },
  })) as { content?: string; html?: string };
  return result.content ?? result.html ?? "";
}

/** Extract links from a URL. */
export async function cfLinks(
  url: string,
): Promise<Array<{ href: string; text: string }>> {
  const result = (await cfFetch("/links", {
    url,
    gotoOptions: { waitUntil: "networkidle0" },
  })) as { links?: Array<{ href: string; text: string }> };
  return result.links ?? [];
}

/** Scrape specific elements from a URL. */
export async function cfScrape(
  url: string,
  selectors: string[],
): Promise<unknown> {
  return cfFetch("/scrape", {
    url,
    elements: selectors.map((s) => ({ selector: s })),
    gotoOptions: { waitUntil: "networkidle0" },
  });
}
