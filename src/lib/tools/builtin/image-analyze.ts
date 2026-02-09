import { z } from "zod";
import { generateText } from "ai";
import { kimi, resolveModel } from "@/lib/provider";
import { extname } from "path";
import type { AgentTool } from "../types";

const MIME_MAP: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".bmp": "image/bmp",
};

export const imageAnalyzeTool: AgentTool<{
  image: string;
  prompt?: string;
}> = {
  name: "image_analyze",
  description: `Analyze an image using a vision model. Accepts an image as:
- A URL (http/https)
- A file path relative to the workspace files directory
- A base64 data URL (data:image/png;base64,...)

Use this tool when the user asks you to look at, describe, analyze, or extract information from an image.`,

  parameters: z.object({
    image: z
      .string()
      .describe(
        "Image source: an HTTP/HTTPS URL, a workspace-relative file path, or a base64 data URL",
      ),
    prompt: z
      .string()
      .optional()
      .describe(
        'What to analyze about the image. Defaults to "Describe this image in detail."',
      ),
  }),

  execute: async (params, context) => {
    const { image, prompt = "Describe this image in detail." } = params;

    try {
      let imageContent: { type: "image"; image: URL } | { type: "image"; image: string; mimeType?: string };

      if (image.startsWith("data:")) {
        // Base64 data URL — extract mime and data
        const match = image.match(/^data:(image\/[^;]+);base64,(.+)$/);
        if (!match) {
          return {
            content: [{ type: "text" as const, text: "Invalid data URL format." }],
            isError: true,
          };
        }
        imageContent = {
          type: "image",
          image: match[2],
          mimeType: match[1],
        };
      } else if (image.startsWith("http://") || image.startsWith("https://")) {
        // URL
        imageContent = { type: "image", image: new URL(image) };
      } else {
        // File path — read via sandbox
        const exists = await context.sandbox.exists(image);
        if (!exists) {
          return {
            content: [
              { type: "text" as const, text: `File not found: "${image}"` },
            ],
            isError: true,
          };
        }

        const ext = extname(image).toLowerCase();
        const mimeType = MIME_MAP[ext];
        if (!mimeType) {
          return {
            content: [
              {
                type: "text" as const,
                text: `Unsupported image format: "${ext}". Supported: ${Object.keys(MIME_MAP).join(", ")}`,
              },
            ],
            isError: true,
          };
        }

        // Read file content as text (base64) from sandbox
        // For local provider this reads the raw file; we need to base64 encode it
        const raw = await context.sandbox.readFile(image);
        // If the content looks like it's already UTF-8 text, it might be binary read as text
        // Use exec to base64 encode the file in the sandbox
        const result = await context.sandbox.exec(`base64 -w0 "${image}"`, { timeout: 10000 });
        const base64 = result.stdout.trim();

        if (!base64) {
          return {
            content: [
              { type: "text" as const, text: `Failed to read image file: "${image}"` },
            ],
            isError: true,
          };
        }

        imageContent = { type: "image", image: base64, mimeType };
      }

      const modelName = resolveModel(null);

      const result = await generateText({
        model: kimi(modelName),
        messages: [
          {
            role: "user",
            content: [
              imageContent,
              { type: "text", text: prompt },
            ],
          },
        ],
        maxTokens: 2048,
      });

      return {
        content: [{ type: "text" as const, text: result.text }],
      };
    } catch (err) {
      return {
        content: [
          {
            type: "text" as const,
            text: `Image analysis failed: ${err instanceof Error ? err.message : String(err)}`,
          },
        ],
        isError: true,
      };
    }
  },

  metadata: { source: "builtin", group: "vision" },
};
