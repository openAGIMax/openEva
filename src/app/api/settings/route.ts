import { auth } from "@/lib/auth";
import { db } from "@/db";
import { users } from "@/db/schema";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401 });

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, session.user.id));

  if (!user) return Response.json({ error: "User not found" }, { status: 404 });

  return Response.json({
    name: user.name,
    email: user.email,
    settings: user.settings ?? {},
  });
}

export async function PATCH(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return new Response("Unauthorized", { status: 401 });

  const body = await req.json();

  await db.update(users)
    .set({
      ...(body.name != null && { name: body.name }),
      ...(body.settings != null && { settings: body.settings }),
    })
    .where(eq(users.id, session.user.id));

  const [updated] = await db
    .select()
    .from(users)
    .where(eq(users.id, session.user.id));

  return Response.json({
    name: updated?.name,
    email: updated?.email,
    settings: updated?.settings ?? {},
  });
}
