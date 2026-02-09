import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { Sidebar } from "@/components/layout/sidebar";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  return (
    <div className="flex h-screen bg-muted p-0 md:gap-3 md:p-3">
      <Sidebar />
      <main className="flex-1 min-w-0 pt-12 md:pt-0">{children}</main>
    </div>
  );
}
