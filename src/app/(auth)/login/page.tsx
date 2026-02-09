"use client";

import { signIn } from "next-auth/react";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isRegister, setIsRegister] = useState(false);
  const [name, setName] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      if (isRegister) {
        const res = await fetch("/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email,
            password,
            name: name || undefined,
            inviteCode,
          }),
        });
        if (!res.ok) {
          const data = await res.json();
          setError(data.error ?? "Registration failed");
          return;
        }
      }

      const result = await signIn("credentials", {
        email,
        password,
        redirect: false,
      });

      if (result?.error) {
        setError("Invalid credentials");
      } else {
        router.push("/chat");
      }
    } finally {
      setLoading(false);
    }
  }

  function toggleMode() {
    setIsRegister(!isRegister);
    setError("");
  }

  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      {/* Left Brand Panel */}
      <div className="relative flex w-full flex-col justify-between overflow-hidden bg-gradient-to-br from-indigo-950 via-violet-900 to-purple-800 p-8 text-white animate-gradient-shift lg:w-[60%] lg:p-16">
        {/* Floating particles */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute left-[10%] top-[15%] h-2 w-2 rounded-full bg-white/20 animate-float-particle" />
          <div className="absolute left-[25%] top-[45%] h-3 w-3 rounded-full bg-violet-300/20 animate-float-particle-alt" style={{ animationDelay: "1s" }} />
          <div className="absolute left-[60%] top-[20%] h-2.5 w-2.5 rounded-full bg-indigo-300/20 animate-float-particle" style={{ animationDelay: "2s" }} />
          <div className="absolute left-[75%] top-[60%] h-2 w-2 rounded-full bg-white/15 animate-float-particle-alt" style={{ animationDelay: "0.5s" }} />
          <div className="absolute left-[40%] top-[75%] h-3 w-3 rounded-full bg-purple-300/20 animate-float-particle" style={{ animationDelay: "3s" }} />
          <div className="absolute left-[85%] top-[35%] h-1.5 w-1.5 rounded-full bg-white/25 animate-float-particle-alt" style={{ animationDelay: "1.5s" }} />
          <div className="absolute left-[15%] top-[85%] h-2 w-2 rounded-full bg-violet-200/15 animate-float-particle" style={{ animationDelay: "4s" }} />
          <div className="absolute left-[50%] top-[10%] h-2.5 w-2.5 rounded-full bg-indigo-200/20 animate-float-particle-alt" style={{ animationDelay: "2.5s" }} />
          {/* Soft glow orbs */}
          <div className="absolute left-[20%] top-[30%] h-48 w-48 rounded-full bg-violet-500/10 blur-3xl animate-soft-glow" />
          <div className="absolute left-[60%] top-[50%] h-64 w-64 rounded-full bg-indigo-500/10 blur-3xl animate-soft-glow" style={{ animationDelay: "2s" }} />
        </div>

        {/* Content */}
        <div className="relative z-10">
          {/* Logo */}
          <div className="mb-12 lg:mb-16">
            <h1 className="text-4xl font-light tracking-wide lg:text-5xl">
              <span className="font-serif italic">open</span>
              <span className="font-semibold">Eva</span>
            </h1>
          </div>

          {/* Tagline */}
          <div className="mb-12 max-w-lg">
            <h2 className="mb-4 text-2xl font-light leading-relaxed lg:text-3xl">
              Your Digital Secretary,
              <br />
              <span className="text-violet-200">Always by Your Side</span>
            </h2>
          </div>

          {/* Feature highlights */}
          <div className="space-y-5">
            <FeatureItem
              icon={
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
                </svg>
              }
              text="Proactive reminders & schedule management"
            />
            <FeatureItem
              icon={
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z" />
                </svg>
              }
              text="Intelligent analysis & suggestions"
            />
            <FeatureItem
              icon={
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285Z" />
                </svg>
              }
              text="Always responsive, always reliable"
            />
          </div>
        </div>

        {/* Quote at bottom */}
        <div className="relative z-10 mt-12">
          <p className="font-serif text-xl italic text-violet-200/80 lg:text-2xl">
            &ldquo;May I help you?&rdquo;
          </p>
        </div>
      </div>

      {/* Right Form Panel */}
      <div className="flex w-full items-center justify-center bg-white p-8 lg:w-[40%] lg:p-16">
        <div className="w-full max-w-sm">
          <div key={isRegister ? "register" : "login"} className="animate-fade-in-up">
            {/* Form header */}
            <div className="mb-8">
              <h2 className="text-2xl font-semibold text-gray-900">
                {isRegister ? "Create Account" : "Welcome back"}
              </h2>
              <p className="mt-2 text-sm text-gray-500">
                {isRegister
                  ? "Join openEva with your invitation code"
                  : "Sign in to continue to openEva"}
              </p>
            </div>

            {/* Form */}
            <form onSubmit={handleSubmit} className="space-y-4">
              {isRegister && (
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">
                    Name
                  </label>
                  <Input
                    placeholder="Your name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="h-11"
                  />
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-sm font-medium text-gray-700">
                  Email
                </label>
                <Input
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="h-11"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-gray-700">
                  Password
                </label>
                <Input
                  type="password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="h-11"
                />
              </div>

              {isRegister && (
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-gray-700">
                    <span className="inline-flex items-center gap-1.5">
                      <svg className="h-3.5 w-3.5 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z" />
                      </svg>
                      Invitation Code
                    </span>
                  </label>
                  <Input
                    type="text"
                    placeholder="Enter your invitation code"
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value)}
                    required
                    className="h-11"
                  />
                </div>
              )}

              {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
                  {error}
                </div>
              )}

              <Button
                type="submit"
                className="h-11 w-full bg-indigo-950 text-white hover:bg-indigo-900"
                disabled={loading}
              >
                {loading ? (
                  <span className="inline-flex items-center gap-2">
                    <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                    </svg>
                    {isRegister ? "Creating account..." : "Signing in..."}
                  </span>
                ) : (
                  isRegister ? "Create Account" : "Sign In"
                )}
              </Button>

              <div className="pt-2 text-center">
                <button
                  type="button"
                  className="text-sm text-gray-500 transition-colors hover:text-indigo-900"
                  onClick={toggleMode}
                >
                  {isRegister
                    ? "Already have an account? Sign In"
                    : "No account? Register"}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}

function FeatureItem({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <div className="flex items-center gap-3 text-sm text-violet-100/90 lg:text-base">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10">
        {icon}
      </div>
      <span>{text}</span>
    </div>
  );
}
