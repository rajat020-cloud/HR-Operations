"use client";

import React, { useState } from "react";
import { HelpCircle, PlayCircle, CheckCircle2 } from "lucide-react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
  Button,
} from "@/components/ui";
import { OnboardingWalkthrough } from "@/components/shared/OnboardingWalkthrough";

const FAQS = [
  {
    q: "How do I approve or reject an employee request?",
    a: "Open 'Employee Requests' or 'Tasks & Approvals' from the left menu. Click 'Approve' to confirm, or 'Reject' and enter a short reason so the requester knows what to update.",
  },
  {
    q: "How do I find out why an employee's onboarding is delayed?",
    a: "Go to 'Issues to Resolve' or check 'Needs Your Attention' on the Home page. Each issue clearly explains what happened, why it is delayed, who needs to act, and gives you a button to send a reminder.",
  },
  {
    q: "How do I add a new employee and start their onboarding?",
    a: "Go to 'Team & Employees' and click 'Add New Employee'. Follow the 4 simple steps, then go to 'Employee Onboarding' to launch their onboarding checklist.",
  },
  {
    q: "What can I ask the AI Assistant?",
    a: "You can ask everyday questions like 'What do I need to do today?', 'Which employees are joining this week?', or 'Why is Rahul's onboarding delayed?'.",
  },
  {
    q: "Do I need to refresh the page to see updates from my team?",
    a: "No. PeopleOps Sentinel updates automatically in real time whenever a teammate approves a request, completes a task, or resolves an issue.",
  },
];

export default function HelpCentrePage() {
  const [showGuide, setShowGuide] = useState(false);

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight flex items-center gap-2">
            <HelpCircle className="h-5 w-5 text-emerald-500" />
            Help Centre
          </h1>
          <p className="text-xs text-[var(--muted-foreground)]">
            Simple instructions, frequently asked questions, and a guided tour of PeopleOps Sentinel.
          </p>
        </div>
        <Button size="sm" onClick={() => setShowGuide(true)}>
          <PlayCircle className="h-4 w-4" />
          Start Guided Tour
        </Button>
      </div>

      <div className="space-y-3">
        {FAQS.map((item) => (
          <Card key={item.q}>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                {item.q}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <CardDescription className="text-xs leading-relaxed text-[var(--foreground)]/85">
                {item.a}
              </CardDescription>
            </CardContent>
          </Card>
        ))}
      </div>

      <OnboardingWalkthrough forceOpen={showGuide} onClose={() => setShowGuide(false)} />
    </div>
  );
}
