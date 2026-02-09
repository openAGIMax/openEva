import { auth } from "@/lib/auth";
import { db } from "@/db";
import { tools } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getAllBuiltinTools } from "@/lib/tools/builtin";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401 });

  // Builtin tools
  const builtinList = getAllBuiltinTools().map((t) => ({
    id: `builtin:${t.name}`,
    name: t.name,
    description: t.description,
    source: "builtin" as const,
    enabled: true,
    group: t.metadata?.group ?? "general",
  }));

  // User-registered custom tools
  const customRows = await db
    .select()
    .from(tools)
    .where(eq(tools.userId, session.user.id));
  const customList = customRows.map((t) => ({
    id: t.id,
    name: t.name,
    description: t.description,
    source: t.source,
    enabled: t.enabled ?? true,
    group: "custom",
  }));

  return Response.json([...builtinList, ...customList]);
}
