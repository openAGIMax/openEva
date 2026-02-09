import { hybridSearch } from "@/lib/memory/search";
import { auth } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401 });

  const { query, maxResults, agentId } = await req.json();

  const results = await hybridSearch(query, {
    userId: session.user.id,
    agentId,
    maxResults: maxResults ?? 10,
  });

  return Response.json(results);
}
