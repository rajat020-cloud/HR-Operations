"use client";

import React, { useState } from "react";
import { Bot, Send, Sparkles, Database, Copy, Check, RotateCcw } from "lucide-react";
import {
  Card,
  CardContent,
  Button,
  Badge,
  Input,
} from "@/components/ui";
import { toast } from "sonner";

interface CopilotTurn {
  id: string;
  question: string;
  answer: string;
  source: "gemini" | "deterministic-fallback";
  toolsUsed: string[];
  supportingRecords: Record<string, unknown>;
}

const SAMPLE_PROMPTS = [
  "What do I need to do today?",
  "Which employees are joining this week?",
  "Why is Rahul's onboarding delayed?",
  "Show me approvals waiting for my response.",
  "Which tasks are overdue?",
  "Has the IT team completed the pending work?",
];

export default function CopilotPage() {
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [lastErrorQuery, setLastErrorQuery] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [history, setHistory] = useState<CopilotTurn[]>([]);

  const askCopilot = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setLoading(true);
    setLastErrorQuery(null);
    setQuery("");
    try {
      const res = await fetch("/api/ai/copilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLastErrorQuery(trimmed);
        toast.error(data.error || "Copilot request failed");
        return;
      }
      setHistory((prev) => [
        ...prev,
        {
          id: `${Date.now()}`,
          question: trimmed,
          answer: data.answer,
          source: data.source,
          toolsUsed: data.toolsUsed || [],
          supportingRecords: data.supportingRecords || {},
        },
      ]);
    } catch {
      setLastErrorQuery(trimmed);
      toast.error("Failed to reach AI Copilot");
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      toast.success("Response copied to clipboard");
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      toast.error("Copy failed");
    }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-8.5rem)] max-w-5xl mx-auto">
      <div className="mb-4">
        <h1 className="text-xl font-semibold tracking-tight flex items-center gap-2">
          <Bot className="h-5 w-5 text-emerald-500" />
          AI Assistant
        </h1>
        <p className="text-xs text-[var(--muted-foreground)]">
          Ask everyday HR questions in plain English—get instant answers from your team&apos;s live records.
        </p>
      </div>

      {/* Chat Thread */}
      <Card className="flex-1 flex flex-col overflow-hidden">
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
          {history.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center space-y-3 py-12">
              <div className="h-12 w-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-500">
                <Sparkles className="h-6 w-6" />
              </div>
              <div className="text-sm font-semibold">Sentinel Operational Copilot Ready</div>
              <p className="text-xs text-[var(--muted-foreground)] max-w-md">
                Select a suggested operational question below or type your own query to inspect live bottlenecks and root causes.
              </p>
            </div>
          ) : (
            history.map((turn) => (
              <div key={turn.id} className="space-y-3">
                {/* User Message */}
                <div className="flex justify-end">
                  <div className="max-w-xl rounded-2xl rounded-tr-sm bg-[var(--muted)] border border-[var(--border)] px-4 py-2.5 text-sm">
                    {turn.question}
                  </div>
                </div>

                {/* Sentinel AI Response */}
                <div className="flex items-start gap-3">
                  <div className="h-8 w-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-500 shrink-0 mt-0.5">
                    <Sparkles className="h-4 w-4" />
                  </div>
                  <div className="flex-1 min-w-0 rounded-2xl rounded-tl-sm border border-emerald-500/25 bg-emerald-500/[0.04] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                        PeopleOps Sentinel
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-[var(--muted-foreground)] hidden sm:inline-flex items-center gap-1">
                          <Database className="h-3 w-3" />
                          {turn.toolsUsed.join(", ")}
                        </span>
                        <Badge className="bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/25">
                          {turn.source === "gemini" ? "Gemini AI" : "Deterministic Engine"}
                        </Badge>
                        <button
                          type="button"
                          aria-label="Copy response"
                          onClick={() => handleCopy(turn.id, turn.answer)}
                          className="p-1 rounded hover:bg-[var(--muted)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
                        >
                          {copiedId === turn.id ? (
                            <Check className="h-3.5 w-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="text-sm whitespace-pre-line leading-relaxed break-words">
                      {turn.answer}
                    </div>

                    <details className="text-xs pt-1">
                      <summary className="cursor-pointer text-[var(--muted-foreground)] hover:text-[var(--foreground)] font-medium">
                        Inspect Supporting Database Records
                      </summary>
                      <pre className="mt-2 p-3 rounded-lg bg-zinc-950 text-zinc-200 overflow-x-auto text-[11px] max-h-56">
                        {JSON.stringify(turn.supportingRecords, null, 2)}
                      </pre>
                    </details>
                  </div>
                </div>
              </div>
            ))
          )}

          {lastErrorQuery && (
            <div className="p-3 rounded-xl border border-red-500/30 bg-red-500/8 flex items-center justify-between gap-3 text-xs">
              <span>Failed to get response for: &ldquo;{lastErrorQuery}&rdquo;</span>
              <Button size="sm" variant="outline" onClick={() => askCopilot(lastErrorQuery)}>
                <RotateCcw className="h-3.5 w-3.5" />
                Retry
              </Button>
            </div>
          )}
        </div>

        {/* Bottom Docked Prompt Bar */}
        <CardContent className="p-3 sm:p-4 border-t border-[var(--border)] bg-[var(--card)] space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {SAMPLE_PROMPTS.map((p) => (
              <button
                key={p}
                type="button"
                disabled={loading}
                onClick={() => askCopilot(p)}
                className="text-[11px] px-2.5 py-1 rounded-full border border-[var(--border)] bg-[var(--muted)]/50 hover:border-emerald-500/50 hover:text-emerald-500 transition-colors cursor-pointer"
              >
                {p}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              askCopilot(query);
            }}
            className="flex gap-2"
          >
            <Input
              aria-label="Ask HR operations question"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ask a question about HR operations..."
              disabled={loading}
            />
            <Button type="submit" disabled={loading || !query.trim()}>
              <Send className="h-4 w-4" />
              <span className="hidden sm:inline">{loading ? "Thinking..." : "Send"}</span>
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
