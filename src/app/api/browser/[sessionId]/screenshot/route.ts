import { browserSessions } from "@/lib/browser/session-manager";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const { sessionId } = await params;
  const b64 = browserSessions.getLastScreenshot(sessionId);

  if (!b64) {
    return new Response("No screenshot available", { status: 404 });
  }

  const buffer = Buffer.from(b64, "base64");
  return new Response(buffer, {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "no-cache",
    },
  });
}
