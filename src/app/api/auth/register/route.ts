import { db } from "@/db";
import { users, agents } from "@/db/schema";
import { eq } from "drizzle-orm";
import { initializeWorkspace } from "@/lib/workspace";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const { email, password, name, inviteCode } = await req.json();

  if (!email || !password) {
    return Response.json(
      { error: "Email and password required" },
      { status: 400 },
    );
  }

  const expectedCode = process.env.INVITE_CODE;
  if (expectedCode && inviteCode !== expectedCode) {
    return Response.json(
      { error: "Invalid invitation code" },
      { status: 403 },
    );
  }

  const [existing] = await db
    .select()
    .from(users)
    .where(eq(users.email, email));

  if (existing) {
    return Response.json(
      { error: "Email already registered" },
      { status: 409 },
    );
  }

  const [user] = await db
    .insert(users)
    .values({
      email,
      name: name ?? email.split("@")[0],
      passwordHash: password,
    })
    .returning();

  // Initialize workspace and set path on user
  const workspacePath = initializeWorkspace(user.id);
  await db.update(users)
    .set({ workspacePath })
    .where(eq(users.id, user.id));

  // Create default agent
  await db.insert(agents)
    .values({
      userId: user.id,
      name: "Assistant",
      description: "Your personal AI assistant",
      model: "kimi-for-coding",
      isDefault: true,
      memoryConfig: { enabled: true },
    });

  return Response.json({ id: user.id, email: user.email });
}
