"use client";

import React, { useState, useSyncExternalStore } from "react";
import { X, ArrowRight, ArrowLeft, CheckCircle2, Sparkles } from "lucide-react";
import { Button, Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui";

const STORAGE_KEY = "peopleops_walkthrough_completed_v1";

const STEPS = [
  {
    title: "Welcome to PeopleOps Sentinel",
    description:
      "PeopleOps Sentinel helps your HR team spot delays early, understand why work is stuck, and take action before it affects employees.",
  },
  {
    title: "Understand Your Home Dashboard",
    description:
      "Your Home screen shows Pending Approvals, Issues Requiring Attention, Employees Joining Soon, and Tasks Due Today—all in one glance.",
  },
  {
    title: "Find Pending Tasks",
    description:
      "Under 'Your Pending Tasks' and 'Tasks & Approvals', you can see every task due today and mark items complete with one click.",
  },
  {
    title: "Approve Employee Requests",
    description:
      "Open 'Employee Requests' or 'Tasks & Approvals' to review onboarding or access requests. Click Approve or Reject with a clear confirmation.",
  },
  {
    title: "Resolve HR Issues",
    description:
      "In 'Issues to Resolve', every problem is explained in plain English—what happened, why it happened, who needs to act, and what to do next.",
  },
  {
    title: "Use the AI Assistant",
    description:
      "Have a question like 'Which employees are joining this week?' or 'Why is Rahul's onboarding delayed?' Ask the AI Assistant anytime.",
  },
];

const emptySubscribe = () => () => {};

export function OnboardingWalkthrough({
  forceOpen = false,
  onClose,
}: {
  forceOpen?: boolean;
  onClose?: () => void;
}) {
  const isCompletedInStorage = useSyncExternalStore(
    emptySubscribe,
    () => typeof window !== "undefined" && localStorage.getItem(STORAGE_KEY) === "true",
    () => true
  );

  const [dismissed, setDismissed] = useState(false);
  const [step, setStep] = useState(0);

  const visible = forceOpen || (!isCompletedInStorage && !dismissed);
  if (!visible) return null;

  const finish = () => {
    if (typeof window !== "undefined") {
      localStorage.setItem(STORAGE_KEY, "true");
    }
    setDismissed(true);
    setStep(0);
    onClose?.();
  };

  const current = STEPS[step];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="walkthrough-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
    >
      <Card className="w-full max-w-lg border-emerald-500/40 shadow-2xl">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-500">
              <Sparkles className="h-3.5 w-3.5" />
              Quick Guide · Step {step + 1} of {STEPS.length}
            </span>
            <button
              type="button"
              onClick={finish}
              aria-label="Skip walkthrough"
              className="text-xs text-[var(--muted-foreground)] hover:text-[var(--foreground)] inline-flex items-center gap-1 cursor-pointer"
            >
              Skip walkthrough
              <X className="h-4 w-4" />
            </button>
          </div>
          <CardTitle id="walkthrough-title" className="text-lg pt-2">
            {current.title}
          </CardTitle>
          <CardDescription className="text-sm leading-relaxed pt-1">
            {current.description}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Progress dots */}
          <div className="flex gap-1.5">
            {STEPS.map((_, idx) => (
              <div
                key={idx}
                className={`h-1.5 flex-1 rounded-full transition-colors ${
                  idx <= step ? "bg-emerald-500" : "bg-[var(--muted)]"
                }`}
              />
            ))}
          </div>

          <div className="flex items-center justify-between pt-1">
            <Button
              variant="outline"
              size="sm"
              disabled={step === 0}
              onClick={() => setStep((s) => Math.max(0, s - 1))}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Previous
            </Button>

            {step < STEPS.length - 1 ? (
              <Button size="sm" onClick={() => setStep((s) => s + 1)}>
                Next
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            ) : (
              <Button size="sm" onClick={finish}>
                <CheckCircle2 className="h-3.5 w-3.5" />
                Finish
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
