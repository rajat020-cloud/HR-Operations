import { chromium } from "playwright";

const BASE = "http://localhost:3000";

async function login(browser, email) {
  const ctx = await browser.newContext();
  await ctx.addInitScript(() => {
    localStorage.setItem("peopleops_walkthrough_completed_v1", "true");
  });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  await page.fill("#login-email", email);
  await page.fill("#login-password", "Password123!");
  await page.click('button[type="submit"]');
  await page.waitForURL(`${BASE}/`, { timeout: 15000 });
  await page.locator("nav").waitFor({ timeout: 10000 });
  return { ctx, page };
}

async function main() {
  const browser = await chromium.launch({ headless: true });

  const admin = await login(browser, "admin@sentinel.io");
  const hr = await login(browser, "hr@sentinel.io");
  const mgr = await login(browser, "manager@sentinel.io");
  const emp = await login(browser, "rahul.sharma@sentinel.io");

  try {
    // 1. Sidebar Visibility Checks
    const empNav = await emp.page.locator("nav").innerText();
    for (const forbidden of [
      "Issues to Resolve",
      "Recruitment",
      "Team & Employees",
      "Reports",
      "What Is Blocking Work?",
    ]) {
      if (empNav.includes(forbidden)) {
        throw new Error(`Employee sidebar should NOT show "${forbidden}"`);
      }
    }
    for (const allowed of ["Home", "Employee Onboarding", "Employee Requests", "AI Assistant"]) {
      if (!empNav.includes(allowed)) {
        throw new Error(`Employee sidebar MUST show "${allowed}"`);
      }
    }
    console.log("1. Employee sidebar verified (only authorized items visible)");

    const mgrNav = await mgr.page.locator("nav").innerText();
    if (mgrNav.includes("Recruitment")) {
      throw new Error("Department Manager sidebar should NOT show Recruitment");
    }
    if (!mgrNav.includes("Issues to Resolve") || !mgrNav.includes("Team & Employees")) {
      throw new Error("Department Manager sidebar missing expected items");
    }
    console.log("2. Department Manager sidebar verified");

    // Settings: User & Role Management ONLY visible to Admin
    await admin.page.goto(`${BASE}/settings`, { waitUntil: "networkidle" });
    await admin.page.locator("text=Team Accounts & Role Management").waitFor({ timeout: 8000 });
    await hr.page.goto(`${BASE}/settings`, { waitUntil: "networkidle" });
    if (await hr.page.locator("text=Team Accounts & Role Management").isVisible()) {
      throw new Error("HR Manager should NOT see User & Role Management in Settings");
    }
    console.log("3. User & Role Management strictly restricted to Admin");

    // 2. Direct URL Access Protection
    for (const path of ["/exceptions", "/team", "/analytics", "/dependency-map", "/workflows?category=Recruitment+Process"]) {
      await emp.page.goto(`${BASE}${path}`, { waitUntil: "networkidle" });
      await emp.page.locator("text=Access Restricted").waitFor({ timeout: 8000 });
    }
    await mgr.page.goto(`${BASE}/workflows?category=Recruitment+Process`, { waitUntil: "networkidle" });
    await mgr.page.locator("text=Access Restricted").waitFor({ timeout: 8000 });
    console.log("4. Direct restricted URL access blocked for Employee & Department Manager");

    // 3. Backend API 403 Enforcement
    const empApiChecks = await emp.page.evaluate(async () => {
      const endpoints = [
        "/api/exceptions",
        "/api/employees",
        "/api/analytics/departments",
        "/api/audit-logs",
        "/api/users",
        "/api/workflows?category=Recruitment%20Process",
      ];
      return Promise.all(endpoints.map(async (u) => ({ u, status: (await fetch(u)).status })));
    });
    for (const c of empApiChecks) {
      if (c.status !== 403) throw new Error(`Employee ${c.u} expected 403, got ${c.status}`);
    }

    const hrCreateUserStatus = await hr.page.evaluate(async () => {
      const r = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "X", email: "x@x.com", password: "Password123!", role: "Admin" }),
      });
      return r.status;
    });
    if (hrCreateUserStatus !== 403) {
      throw new Error(`HR Manager POST /api/users expected 403, got ${hrCreateUserStatus}`);
    }
    console.log("5. Backend API 403 enforcement verified across all restricted endpoints");

    // 4. Self-Approval Prevention
    const selfApprRes = await mgr.page.evaluate(async () => {
      const createR = await fetch("/api/approvals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `Self Approval Test ${Date.now()}`,
          actionType: "SLA Override",
          approverRole: "Department Manager",
        }),
      });
      const created = await createR.json();
      const apprStatus = (
        await fetch(`/api/approvals/${created.approval._id}/approve`, { method: "POST" })
      ).status;
      return apprStatus;
    });
    if (selfApprRes !== 403) {
      throw new Error(`Self-approval expected 403, got ${selfApprRes}`);
    }
    console.log("6. Self-approval prevention verified (403)");

    // 5. Real-Time Permission Update (Admin changes Dept Manager -> Employee -> back to Dept Manager)
    const usersList = await admin.page.evaluate(async () => (await fetch("/api/users")).json());
    const mgrUser = usersList.users.find((u) => u.email === "manager@sentinel.io");
    if (!mgrUser) throw new Error("manager@sentinel.io not found");

    await mgr.page.goto(`${BASE}/`, { waitUntil: "networkidle" });
    await mgr.page.locator("nav").locator("text=Issues to Resolve").waitFor({ timeout: 5000 });

    // Demote manager@sentinel.io -> Employee
    await admin.page.evaluate(async (id) => {
      await fetch(`/api/users/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: "Employee" }),
      });
    }, mgrUser._id);

    // Wait for mgr.page sidebar to automatically drop "Issues to Resolve" without refresh!
    await mgr.page.locator("nav").locator("text=Issues to Resolve").waitFor({ state: "detached", timeout: 10000 });
    const demotedApiStatus = await mgr.page.evaluate(async () => (await fetch("/api/exceptions")).status);
    if (demotedApiStatus !== 403) {
      throw new Error(`Demoted user API expected 403 immediately, got ${demotedApiStatus}`);
    }

    // Restore manager@sentinel.io -> Department Manager
    await admin.page.evaluate(async (id) => {
      await fetch(`/api/users/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: "Department Manager" }),
      });
    }, mgrUser._id);
    await mgr.page.locator("nav").locator("text=Issues to Resolve").waitFor({ timeout: 10000 });
    console.log("7. Real-time role & permission update verified across live tab without re-login");

    console.log("ALL 4-ROLE RBAC SECURITY & VISIBILITY TESTS PASSED!");
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error("RBAC_E2E_FAILED:", e);
  process.exit(1);
});
