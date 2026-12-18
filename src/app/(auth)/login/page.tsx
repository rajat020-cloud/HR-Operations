"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ShieldAlert,
  ArrowRight,
  Lock,
  Mail,
  Radar,
  Network,
  Sparkles,
  RefreshCw,
  Eye,
  EyeOff,
} from "lucide-react";
import { Button, Input } from "@/components/ui";
import { toast } from "sonner";

const ROLE_PRESETS = [
  { label: "Admin", email: "admin@sentinel.io" },
  { label: "HR Manager", email: "hr@sentinel.io" },
  { label: "Dept Manager", email: "manager@sentinel.io" },
  { label: "Employee", email: "rahul.sharma@sentinel.io" },
];

const CAPABILITIES = [
  {
    icon: Radar,
    title: "Early Issue Detection",
    desc: "Automatically spot overdue tasks, SLA risks, and onboarding delays.",
  },
  {
    icon: Network,
    title: "Blocker Identification",
    desc: "Trace dependencies in plain language to see what is holding up work.",
  },
  {
    icon: Sparkles,
    title: "AI-Powered Insights",
    desc: "Get clear explanations and recommended next steps from live data.",
  },
  {
    icon: RefreshCw,
    title: "Real-Time HR Operations",
    desc: "Keep HR, IT, managers, and employees synchronised automatically.",
  },
];

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");

    if (!email.trim() || !password) {
      setErrorMsg("Please enter both your work email and password.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Invalid email or password.";
        setErrorMsg(msg);
        toast.error(msg);
        return;
      }
      toast.success(`Signed in as ${data.user.name}`);
      router.replace("/");
    } catch {
      const msg = "Unable to connect right now. Please try again.";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#060a08] text-zinc-100 flex items-center justify-center p-4 sm:p-6 lg:p-10 relative overflow-hidden">
      {/* Subtle Architectural Grid + Emerald Ambient Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.16]"
        style={{
          backgroundImage:
            "radial-gradient(circle at 1px 1px, rgba(16,185,129,0.28) 1px, transparent 0)",
          backgroundSize: "28px 28px",
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-48 left-1/4 h-[520px] w-[520px] rounded-full bg-emerald-500/12 blur-[130px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-48 right-1/4 h-[420px] w-[420px] rounded-full bg-emerald-600/10 blur-[130px]"
      />

      <div className="w-full max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center relative z-10">
        {/* Left Brand & Capabilities */}
        <div className="lg:col-span-7 space-y-8">
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center gap-2.5">
              <div className="h-10 w-10 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-400 shadow-lg shadow-emerald-500/10">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <div>
                <div className="text-sm font-semibold tracking-tight text-white">
                  PeopleOps Sentinel
                </div>
                <div className="text-[10px] uppercase tracking-widest text-emerald-400/90">
                  HR Operations Intelligence
                </div>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-medium text-emerald-400">
              AI-Powered HR Operations
            </span>
          </div>

          <div className="space-y-4">
            <h1 className="text-4xl sm:text-5xl font-bold tracking-tight leading-[1.08] text-white">
              Detect. Understand.{" "}
              <span className="bg-gradient-to-r from-emerald-400 to-teal-300 bg-clip-text text-transparent">
                Resolve.
              </span>
            </h1>
            <p className="text-sm sm:text-base text-zinc-400 max-w-xl leading-relaxed">
              An intelligent HR operations platform that keeps your people processes on track—helping teams spot delays early, understand what is blocking work, and resolve issues together in real time.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {CAPABILITIES.map((cap) => {
              const Icon = cap.icon;
              return (
                <div
                  key={cap.title}
                  className="p-4 rounded-xl border border-white/8 bg-white/[0.025] backdrop-blur-sm hover:border-emerald-500/35 transition-colors flex items-start gap-3"
                >
                  <div className="h-9 w-9 rounded-lg bg-emerald-500/12 border border-emerald-500/25 flex items-center justify-center text-emerald-400 shrink-0 mt-0.5">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-zinc-100">{cap.title}</div>
                    <div className="text-[11px] text-zinc-400 mt-1 leading-snug">
                      {cap.desc}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Enterprise Sign-In Card */}
        <div className="lg:col-span-5">
          <div className="relative rounded-2xl border border-white/12 bg-[#0c1210]/90 backdrop-blur-xl shadow-2xl overflow-hidden">
            <div className="h-1 w-full bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-600" />

            <div className="p-6 sm:p-8 space-y-6">
              <div className="space-y-1.5">
                <h2 className="text-xl font-semibold tracking-tight text-white">
                  Welcome to{" "}
                  <span className="text-emerald-400">PeopleOps Sentinel</span>
                </h2>
                <p className="text-xs text-zinc-400">
                  Sign in to your workspace to manage HR operations.
                </p>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {ROLE_PRESETS.map((preset) => {
                  const active = email === preset.email;
                  return (
                    <button
                      key={preset.email}
                      type="button"
                      onClick={() => {
                        setEmail(preset.email);
                        setPassword("Password123!");
                        setErrorMsg("");
                      }}
                      className={`px-2 py-2 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer truncate ${
                        active
                          ? "border-emerald-500 bg-emerald-500/15 text-emerald-400"
                          : "border-white/10 bg-white/[0.03] text-zinc-300 hover:border-emerald-500/40 hover:text-white"
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="p-3 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-300"
                >
                  {errorMsg}
                </div>
              )}

              <form onSubmit={handleLogin} className="space-y-4" noValidate>
                <div className="space-y-1.5">
                  <label htmlFor="login-email" className="text-xs font-medium text-zinc-300">
                    Work Email
                  </label>
                  <div className="relative">
                    <Mail className="h-4 w-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500" />
                    <Input
                      id="login-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Enter your work email"
                      className="h-10 pl-10 bg-black/40 border-white/12 text-white placeholder:text-zinc-500 focus-visible:ring-emerald-500"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="login-password" className="text-xs font-medium text-zinc-300">
                      Password
                    </label>
                    <Link
                      href="/forgot-password"
                      className="text-xs text-emerald-400 hover:text-emerald-300 hover:underline"
                    >
                      Forgot password?
                    </Link>
                  </div>
                  <div className="relative">
                    <Lock className="h-4 w-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500" />
                    <Input
                      id="login-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="h-10 pl-10 pr-10 bg-black/40 border-white/12 text-white placeholder:text-zinc-500 focus-visible:ring-emerald-500"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-200 cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <Button
                  type="submit"
                  className="w-full h-10 text-sm font-semibold shadow-lg shadow-emerald-600/20"
                  disabled={loading}
                >
                  {loading ? "Signing in..." : "Sign In"}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </form>

              <div className="pt-4 border-t border-white/10 text-center text-xs text-zinc-400">
                New to your team?{" "}
                <Link
                  href="/register"
                  className="text-emerald-400 hover:text-emerald-300 hover:underline font-medium"
                >
                  Create an account
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
