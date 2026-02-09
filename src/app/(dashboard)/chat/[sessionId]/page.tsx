import { db } from "@/db";
import { messages, sessions, agents } from "@/db/schema";
import { eq, asc, and } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { ChatPanel } from "@/components/chat/chat-panel";

export const dynamic = "force-dynamic";

export default async function ChatSessionPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const userId = session.user.id;
  const { sessionId } = await params;

  const [chatSession] = await db
    .select()
    .from(sessions)
    .where(eq(sessions.id, sessionId))
    .limit(1);

  if (!chatSession || chatSession.userId !== userId) {
    redirect("/chat");
  }

  // Get default agent for sidebar new-chat button
  const [defaultAgent] = await db
    .select()
    .from(agents)
    .where(and(eq(agents.userId, userId), eq(agents.isDefault, true)));

  const history = await db
    .select()
    .from(messages)
    .where(eq(messages.sessionId, sessionId))
    .orderBy(asc(messages.createdAt));

  return (
    <ChatPanel
      sessionId={sessionId}
      agentId={chatSession.agentId}
      defaultAgentId={defaultAgent?.id ?? chatSession.agentId}
      title={chatSession.title ?? undefined}
      initialMessages={history.map((m) => ({
        id: m.id,
        role: m.role as "user" | "assistant",
        content: m.content,
        createdAt: m.createdAt?.toISOString() ?? new Date().toISOString(),
      }))}
    />
  );
}
