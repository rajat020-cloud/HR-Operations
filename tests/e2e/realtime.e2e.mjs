import { chromium } from "playwright";

const BASE_URL = "http://localhost:3000";

async function loginInContext(browser, email) {
  const context = await browser.newContext();
  await context.addInitScript(() => {
    localStorage.setItem("peopleops_walkthrough_completed_v1", "true");
  });
  const page = await context.newPage();
  const consoleErrors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });

  await page.goto(`${BASE_URL}/login`, { waitUntil: "networkidle" });
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', "Password123!");
  await page.click('button[type="submit"]');
  await page.waitForURL(`${BASE_URL}/`, { timeout: 15000 });
  // Dismiss onboarding walkthrough if visible
  const skipBtn = page.locator('button[aria-label="Skip walkthrough"]');
  if (await skipBtn.isVisible({ timeout: 1500 }).catch(() => false)) {
    await skipBtn.click();
  }
  return { context, page, consoleErrors };
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const results = [];
  const latencies = [];

  const hr = await loginInContext(browser, "hr@sentinel.io");
  const emp = await loginInContext(browser, "rahul.sharma@sentinel.io");
  const mgr = await loginInContext(browser, "manager@sentinel.io");
  const admin = await loginInContext(browser, "admin@sentinel.io");

  try {
    // 1. Verify all 4 sessions have Live SSE connection pill
    for (const [label, sess] of [
      ["HR Manager", hr],
      ["Employee", emp],
      ["Dept Manager", mgr],
      ["Admin", admin],
    ]) {
      await sess.page.locator("text=Live").first().waitFor({ timeout: 10000 });
      results.push({ test: `${label} SSE Connected`, status: "PASS" });
    }

    // 2. SCENARIO 1: Approval Synchronisation across Browser B (Employee) -> Browser A (HR) -> Browser B
    await hr.page.goto(`${BASE_URL}/action-center?tab=approvals`, { waitUntil: "networkidle" });
    await emp.page.goto(`${BASE_URL}/action-center?tab=approvals`, { waitUntil: "networkidle" });

    const reqTitle = `PW E2E Laptop Access ${Date.now()}`;
    await emp.page.click('button:has-text("Submit New Request")');
    await emp.page.fill('input[placeholder*="Laptop setup"]', reqTitle);
    const tCreateStart = Date.now();
    await emp.page.click('button:has-text("Send Request")');

    // Wait for HR Browser A to see the new request WITHOUT refreshing
    await hr.page.getByText(reqTitle, { exact: true }).waitFor({ timeout: 10000 });
    const createLatency = Date.now() - tCreateStart;
    latencies.push({ event: "APPROVAL_CREATED", ms: createLatency });
    results.push({ test: "Scenario 1a: Employee->HR Approval Sync (No Refresh)", status: "PASS", ms: createLatency });

    // HR approves the request
    const card = hr.page.locator("div.p-4.rounded-xl", { hasText: reqTitle }).first();
    await card.locator('button:has-text("Approve")').click();
    const tApproveStart = Date.now();
    await hr.page.click('button:has-text("Confirm Approval")');

    // Employee Browser B automatically sees Approved badge WITHOUT refreshing
    const empCard = emp.page.locator("div.p-4.rounded-xl", { hasText: reqTitle }).first();
    await empCard.locator("text=Approved").first().waitFor({ timeout: 10000 });
    const approveLatency = Date.now() - tApproveStart;
    latencies.push({ event: "APPROVAL_APPROVED", ms: approveLatency });
    results.push({ test: "Scenario 1b: HR->Employee Approval Sync (No Refresh)", status: "PASS", ms: approveLatency });

    // 3. SCENARIO 2 & 3: Task Assignment & Completion across HR & Department Manager
    await mgr.page.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
    await hr.page.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });

    // Get an Engineering workflow & department ID via HR session so Engineering Dept Manager is authorised
    const wfData = await hr.page.evaluate(async () => {
      const r = await fetch("/api/workflows");
      return r.json();
    });
    const targetWf =
      wfData.workflows.find((w) => w.departmentId?.name === "Engineering") ||
      wfData.workflows[0];
    const taskTitle = `PW E2E Manager Review ${Date.now()}`;

    const tTaskStart = Date.now();
    const createdTask = await hr.page.evaluate(
      async ({ wfId, deptId, title }) => {
        const r = await fetch("/api/tasks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            workflowId: wfId,
            departmentId: deptId,
            ownerName: "Arjun Verma",
            title,
            dueDate: new Date(Date.now() - 3600 * 1000).toISOString(),
          }),
        });
        return r.json();
      },
      { wfId: targetWf._id, deptId: targetWf.departmentId._id, title: taskTitle }
    );

    // Dept Manager Home page sees task automatically without refresh
    await mgr.page.locator(`text=${taskTitle}`).first().waitFor({ timeout: 10000 });
    const taskAssignLatency = Date.now() - tTaskStart;
    latencies.push({ event: "TASK_CREATED", ms: taskAssignLatency });
    results.push({ test: "Scenario 2: Task Assignment Live Sync", status: "PASS", ms: taskAssignLatency });

    // Dept Manager marks task done -> HR sees it removed from Pending Tasks without refresh
    const tCompleteStart = Date.now();
    await mgr.page.evaluate(async (tid) => {
      await fetch(`/api/tasks/${tid}/complete`, { method: "POST" });
    }, createdTask.task._id);

    await hr.page.getByText(taskTitle, { exact: true }).waitFor({ state: "detached", timeout: 10000 });
    const taskCompleteLatency = Date.now() - tCompleteStart;
    latencies.push({ event: "TASK_COMPLETED", ms: taskCompleteLatency });
    results.push({ test: "Scenario 3: Task Completion Live Sync", status: "PASS", ms: taskCompleteLatency });

    // 4. SCENARIO 6: Notification Persistence & Mark Read across sessions
    await emp.page.goto(`${BASE_URL}/notifications`, { waitUntil: "networkidle" });
    await emp.page.locator(`text=${reqTitle}`).first().waitFor({ timeout: 10000 });
    const markAll = emp.page.locator('button:has-text("Mark All Read")');
    if (await markAll.isVisible()) {
      await markAll.click();
    }
    const empFresh = await loginInContext(browser, "rahul.sharma@sentinel.io");
    await empFresh.page.goto(`${BASE_URL}/notifications`, { waitUntil: "networkidle" });
    await empFresh.page.locator(`text=${reqTitle}`).first().waitFor({ timeout: 10000 });
    await empFresh.context.close();
    results.push({ test: "Scenario 6: Notification Persistence Across Re-login", status: "PASS" });

    // 5. SCENARIO 7: Disconnected User Catch-up
    await emp.page.goto(`${BASE_URL}/action-center?tab=approvals`, { waitUntil: "networkidle" });
    const offlineTitle = `PW Offline Catchup ${Date.now()}`;
    const offlineAppr = await emp.page.evaluate(async (title) => {
      const r = await fetch("/api/approvals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          actionType: "Access Provisioning",
          approverRole: "HR Manager",
          description: "Created before employee went offline",
        }),
      });
      return r.json();
    }, offlineTitle);

    await emp.page.locator(`text=${offlineTitle}`).first().waitFor({ timeout: 10000 });
    await emp.context.setOffline(true);
    await emp.page.waitForTimeout(400);

    // HR approves while Employee is disconnected
    await hr.page.evaluate(async (id) => {
      await fetch(`/api/approvals/${id}/approve`, { method: "POST" });
    }, offlineAppr.approval._id);

    // Employee reconnects -> catches up without manual refresh
    await emp.context.setOffline(false);
    await emp.page.waitForTimeout(300);
    await emp.page.evaluate(() => window.dispatchEvent(new Event("online")));
    const offlineCard = emp.page.locator("div.p-4.rounded-xl", { hasText: offlineTitle }).first();
    await offlineCard.locator("text=Approved").first().waitFor({ timeout: 10000 });
    results.push({ test: "Scenario 7: Disconnected Client Reconnection & Sync", status: "PASS" });

    // 6. SCENARIO 8: Simultaneous Approval Conflict
    const simTitle = `PW Simultaneous ${Date.now()}`;
    const simAppr = await emp.page.evaluate(async (title) => {
      const r = await fetch("/api/approvals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, actionType: "Access Provisioning", approverRole: "HR Manager" }),
      });
      return r.json();
    }, simTitle);

    const [res1, res2] = await Promise.all([
      hr.page.evaluate(async (id) => (await fetch(`/api/approvals/${id}/approve`, { method: "POST" })).status, simAppr.approval._id),
      mgr.page.evaluate(async (id) => (await fetch(`/api/approvals/${id}/approve`, { method: "POST" })).status, simAppr.approval._id),
    ]);
    const sorted = [res1, res2].sort((a, b) => a - b);
    if (sorted[0] !== 200 || sorted[1] !== 409) {
      throw new Error(`Simultaneous approval failed: got ${sorted}`);
    }
    results.push({ test: "Scenario 8: Simultaneous Approval Atomic Conflict [200, 409]", status: "PASS" });

    // 7. SCENARIO 9: Role-Based Event Security
    const empAuditStatus = await emp.page.evaluate(async () => (await fetch("/api/audit-logs")).status);
    if (empAuditStatus !== 403) {
      throw new Error(`Expected 403 for Employee /api/audit-logs, got ${empAuditStatus}`);
    }
    results.push({ test: "Scenario 9: Employee RBAC Isolation (403 on restricted routes)", status: "PASS" });

    // 8. Measure 30 Real-Time Events Latency via SSE
    const sseStats = await hr.page.evaluate(async () => {
      const startSince = new Date(Date.now() - 1000).toISOString();
      const received = [];
      const es = new EventSource(`/api/events/stream?since=${encodeURIComponent(startSince)}`);
      await new Promise((resolve) => es.addEventListener("connected", resolve));
      es.addEventListener("message", (e) => {
        const d = JSON.parse(e.data);
        received.push({ eventId: d.eventId, type: d.type, recvAt: Date.now() });
      });

      const wfRes = await (await fetch("/api/workflows")).json();
      const wf = wfRes.workflows[0];
      const sentTimes = [];
      for (let i = 0; i < 30; i++) {
        const t0 = Date.now();
        const taskRes = await (
          await fetch("/api/tasks", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              workflowId: wf._id,
              departmentId: wf.departmentId._id,
              ownerName: "Siddharth Rao",
              title: `Latency Probe ${i}`,
              dueDate: new Date(Date.now() + 86400000).toISOString(),
            }),
          })
        ).json();
        sentTimes.push({ id: taskRes.task._id, t0 });
      }

      // Wait up to 6s for all 30 events to arrive
      const waitStart = Date.now();
      while (received.length < 30 && Date.now() - waitStart < 6000) {
        await new Promise((r) => setTimeout(r, 100));
      }
      es.close();

      const uniqueIds = new Set(received.map((r) => r.eventId));
      const deltas = received.map((r, idx) => Math.max(1, r.recvAt - (sentTimes[idx]?.t0 || r.recvAt)));
      const avg = deltas.length ? Math.round(deltas.reduce((a, b) => a + b, 0) / deltas.length) : 0;
      const max = deltas.length ? Math.max(...deltas) : 0;
      return { totalReceived: received.length, uniqueCount: uniqueIds.size, avgMs: avg, maxMs: max };
    });

    console.log("E2E_RESULTS:", JSON.stringify({ results, latencies, sseStats }, null, 2));
    console.log("CONSOLE_ERRORS:", {
      hr: hr.consoleErrors.length,
      emp: emp.consoleErrors.length,
      mgr: mgr.consoleErrors.length,
      admin: admin.consoleErrors.length,
    });
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error("E2E_FAILED:", err);
  process.exit(1);
});
