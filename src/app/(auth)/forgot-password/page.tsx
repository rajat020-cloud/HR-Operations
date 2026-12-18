"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ShieldAlert, Mail, ArrowLeft, ArrowRight, CheckCircle2 } from "lucide-react";
import { Button, Input } from "@/components/ui";
import { toast } from "sonner";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [submittedMsg, setSubmittedMsg] = useState("");
  const [devResetUrl, setDevResetUrl] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) {
      toast.error("Please enter your work email address.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Unable to process reset request.");
        return;
      }
      setSubmittedMsg(data.message);
      if (data.devResetUrl) setDevResetUrl(data.devResetUrl);
    } catch {
      toast.error("Unable to connect right now. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#060a08] text-zinc-100 flex items-center justify-center p-4 relative overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 left-1/3 h-96 w-96 rounded-full bg-emerald-500/12 blur-[120px]"
      />
      <div className="w-full max-w-md relative z-10 rounded-2xl border border-white/12 bg-[#0c1210]/90 backdrop-blur-xl shadow-2xl overflow-hidden">
        <div className="h-1 w-full bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-600" />
        <div className="p-6 sm:p-8 space-y-6">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-400">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <span className="text-sm font-semibold text-white">PeopleOps Sentinel</span>
          </div>

          <div className="space-y-1.5">
            <h1 className="text-xl font-semibold text-white">Reset your password</h1>
            <p className="text-xs text-zinc-400">
              Enter your work email and we&apos;ll help you regain access to your workspace.
            </p>
          </div>

          {submittedMsg ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-xs text-emerald-200 flex items-start gap-2.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{submittedMsg}</span>
              </div>
              {devResetUrl && (
                <Link href={devResetUrl}>
                  <Button className="w-full">
                    Continue to Password Reset
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
              )}
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="reset-email" className="text-xs font-medium text-zinc-300">
                  Work Email
                </label>
                <div className="relative">
                  <Mail className="h-4 w-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500" />
                  <Input
                    id="reset-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Enter your work email"
                    className="h-10 pl-10 bg-black/40 border-white/12 text-white placeholder:text-zinc-500"
                    required
                  />
                </div>
              </div>
              <Button type="submit" className="w-full h-10" disabled={loading}>
                {loading ? "Sending instructions..." : "Send Reset Link"}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>
          )}

          <div className="pt-2 border-t border-white/10 text-center">
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-emerald-400"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Sign In
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
