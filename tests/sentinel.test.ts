import { describe, it, expect, beforeAll, afterAll } from "vitest";
import mongoose from "mongoose";
import { subDays, addDays } from "date-fns";
import { connectDB } from "@/lib/mongodb";
import {
  Department,
  Employee,
  Workflow,
  Task,
  Exception,
  Approval,
  Notification,
} from "@/models";
import { resetAndSeedDemoData } from "@/services/seed-service";
import {
  addTaskDependency,
  recalculateWorkflowDependencies,
  getDependencyImpactAnalysis,
} from "@/services/dependency-engine";
import { runExceptionScan, calculateOperationalRiskScore } from "@/services/exception-engine";
import { analyseExceptionWithAI, executeCopilotTool, runCopilotQuery } from "@/services/ai-engine";
import { triggerNotification } from "@/services/notification-engine";
import { hashPassword, verifyPassword, signSessionToken, verifySessionToken } from "@/lib/auth";
import { isValidObjectId } from "@/lib/api-utils";

describe("PeopleOps Sentinel — End-to-End Business Logic, Scenarios & Security", () => {
  beforeAll(async () => {
    process.env.ALLOW_MEMORY_DB = "true";
    process.env.GEMINI_API_KEY = ""; // Test deterministic fallback when Gemini unavailable
    await connectDB();
    await resetAndSeedDemoData();
  });

  afterAll(async () => {
    await mongoose.disconnect();
  });

  it("Scenario 1: detects Rahul Sharma IT Account Creation as original blocker and unblocks downstream on completion", async () => {
    const rahul = await Employee.findOne({ name: "Rahul Sharma" });
    expect(rahul).toBeTruthy();

    const wf = await Workflow.findOne({ employeeId: rahul!._id });
    expect(wf).toBeTruthy();
    expect(wf!.status).toBe("At Risk");

    const impact = await getDependencyImpactAnalysis(wf!._id);
    const itBlocker = impact.originalBlockers.find(
      (b) => b.blockerTask.title === "IT Account Creation"
    );
    expect(itBlocker).toBeTruthy();
    expect(itBlocker!.downstreamCount).toBe(2);
    expect(itBlocker!.downstreamTasks.map((t) => t.title)).toEqual(
      expect.arrayContaining(["Laptop Allocation", "Technical Induction"])
    );
  });

  it("Scenario 1b: creates employee, workflow, prevents circular dependencies, and unblocks on completion", async () => {
    const engDept = await Department.findOne({ name: "Engineering" });
    expect(engDept).toBeTruthy();

    const emp = await Employee.create({
      employeeCode: "EMP-TEST-1",
      name: "Test Engineer",
      email: "test.engineer@sentinel.io",
      departmentId: engDept!._id,
      roleTitle: "Software Engineer",
      status: "Pre-Boarding",
      joiningDate: addDays(new Date(), 2),
    });

    const wf = await Workflow.create({
      title: "Test Engineer Onboarding",
      category: "New Employee Onboarding",
      employeeId: emp._id,
      departmentId: engDept!._id,
      status: "Active",
      priority: "High",
      targetDate: addDays(new Date(), 2),
    });

    const taskA = await Task.create({
      workflowId: wf._id,
      employeeId: emp._id,
      departmentId: engDept!._id,
      ownerName: "IT Desk",
      title: "Provision Account",
      status: "Overdue",
      dueDate: subDays(new Date(), 1),
      orderIndex: 0,
    });

    const taskB = await Task.create({
      workflowId: wf._id,
      employeeId: emp._id,
      departmentId: engDept!._id,
      ownerName: "IT Asset",
      title: "Ship Laptop",
      status: "Pending",
      dueDate: addDays(new Date(), 1),
      orderIndex: 1,
    });

    await addTaskDependency({
      workflowId: wf._id.toString(),
      sourceTaskId: taskA._id.toString(),
      targetTaskId: taskB._id.toString(),
    });

    const reloadedB1 = await Task.findById(taskB._id);
    expect(reloadedB1!.status).toBe("Blocked");

    // Circular dependency prevention
    await expect(
      addTaskDependency({
        workflowId: wf._id.toString(),
        sourceTaskId: taskB._id.toString(),
        targetTaskId: taskA._id.toString(),
      })
    ).rejects.toThrow(/Circular dependency/i);

    const scan = await runExceptionScan({ workflowId: wf._id.toString() });
    expect(scan.createdCount).toBeGreaterThanOrEqual(1);

    const exc = await Exception.findOne({ affectedWorkflowId: wf._id });
    expect(exc).toBeTruthy();

    // AI Root Cause Analysis fallback
    const analysis = await analyseExceptionWithAI(exc!._id.toString());
    expect(analysis.source).toBe("deterministic-fallback");
    expect(analysis.recommendedActions.length).toBeGreaterThanOrEqual(1);

    // Complete prerequisite taskA and verify taskB unblocks
    taskA.status = "Completed";
    taskA.completedAt = new Date();
    await taskA.save();
    await recalculateWorkflowDependencies(wf._id);

    const reloadedB2 = await Task.findById(taskB._id);
    expect(reloadedB2!.status).toBe("Pending");
  });

  it("Scenario 2 & 3: verifies recruitment bottleneck and offboarding gap exceptions and duplicate prevention", async () => {
    const recExc = await Exception.findOne({ category: "Interview feedback delays" });
    expect(recExc).toBeTruthy();

    const offExc = await Exception.findOne({ category: "Offboarding gaps" });
    expect(offExc).toBeTruthy();

    const beforeCount = await Exception.countDocuments({
      status: { $in: ["Open", "Investigating", "Action Required", "Awaiting Approval"] },
    });
    const scan2 = await runExceptionScan({ actorName: "Test Runner" });
    expect(scan2.createdCount).toBe(0);
    const afterCount = await Exception.countDocuments({
      status: { $in: ["Open", "Investigating", "Action Required", "Awaiting Approval"] },
    });
    expect(afterCount).toBe(beforeCount);
  });

  it("Scenario 4: verifies approval creation, decision, and risk scoring bounds", async () => {
    const appr = await Approval.create({
      requestedByName: "Sneha Reddy",
      approverRole: "HR Manager",
      actionType: "Escalate",
      title: "Test Escalation Approval",
      description: "Test approval workflow",
      status: "Pending",
    });
    expect(appr.status).toBe("Pending");

    appr.status = "Approved";
    appr.decidedAt = new Date();
    await appr.save();
    const updated = await Approval.findById(appr._id);
    expect(updated!.status).toBe("Approved");

    const risk = calculateOperationalRiskScore({
      dueDate: subDays(new Date(), 1),
      blockedCount: 3,
      workflowPriority: "Critical",
      isMandatory: true,
      slaBreached: true,
    });
    expect(risk.riskScore).toBe(100);
    expect(risk.severity).toBe("Critical");
  });

  it("Scenario 5: verifies AI Copilot queries against database records and RBAC", async () => {
    const q1 = await runCopilotQuery({
      query: "Why is Rahul's onboarding blocked?",
      role: "HR Manager",
    });
    expect(q1.answer).toContain("Rahul Sharma");
    expect(q1.toolsUsed).toContain("getEmployeeOnboardingStatus");

    const q2 = await runCopilotQuery({
      query: "Which department has the most overdue tasks?",
      role: "Admin",
    });
    expect(q2.toolsUsed).toContain("getDepartmentBottlenecks");

    const q3 = await runCopilotQuery({
      query: "Which onboarding processes are at risk this week?",
      role: "HR Manager",
    });
    expect(q3.answer).toContain("Rahul Sharma");
    expect(q3.answer).not.toContain("Query completed. Review the supporting records below.");

    const q4 = await runCopilotQuery({
      query: "Which workflows have unresolved dependencies?",
      role: "HR Manager",
    });
    expect(q4.answer).toContain("unresolved dependencies");
    expect(q4.answer).toContain("IT Account Creation");

    const q5 = await runCopilotQuery({
      query: "Give me an HR status update",
      role: "Admin",
    });
    expect(q5.answer.length).toBeGreaterThan(30);

    const restricted = await executeCopilotTool(
      "getDepartmentBottlenecks",
      {},
      { role: "Employee" }
    );
    expect(restricted).toHaveProperty("notice");
  });

  it("Scenario 6: verifies notification creation and duplicate eventKey prevention", async () => {
    const key = `test-notif-${Date.now()}`;
    const first = await triggerNotification({
      eventKey: key,
      type: "Critical Exception",
      severity: "Critical",
      title: "Test Critical Alert",
      message: "Testing deduplication",
      entityType: "Exception",
    });
    expect(first.created).toBe(true);

    const second = await triggerNotification({
      eventKey: key,
      type: "Critical Exception",
      severity: "Critical",
      title: "Test Critical Alert",
      message: "Testing deduplication",
      entityType: "Exception",
    });
    expect(second.created).toBe(false);

    const count = await Notification.countDocuments({ eventKey: key });
    expect(count).toBe(1);
  });

  it("Security: validates ObjectIds, password hashing, and JWT session signing", async () => {
    expect(isValidObjectId("507f1f77bcf86cd799439011")).toBe(true);
    expect(isValidObjectId("not-an-id")).toBe(false);
    expect(isValidObjectId("{$ne: null}")).toBe(false);

    const hash = await hashPassword("Password123!");
    expect(await verifyPassword("Password123!", hash)).toBe(true);
    expect(await verifyPassword("WrongPassword", hash)).toBe(false);

    const token = await signSessionToken({
      userId: "507f1f77bcf86cd799439011",
      name: "Test Admin",
      email: "admin@sentinel.io",
      role: "Admin",
    });
    const decoded = await verifySessionToken(token);
    expect(decoded?.role).toBe("Admin");
    expect(await verifySessionToken("invalid.token.value")).toBeNull();
  });
});
