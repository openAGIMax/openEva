import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Agent System",
  description: "AI Agent System with MCP, Skills, Tools and Memory",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
