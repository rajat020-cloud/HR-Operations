import { chromium } from "playwright";

const BASE = "http://localhost:3000";

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  await context.addInitScript(() => {
    localStorage.setItem("peopleops_walkthrough_completed_v1", "true");
  });
  const page = await context.newPage();

  // 1. Verify /login has NO demo content and empty fields
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  const bodyText = await page.locator("body").innerText();
  if (
    bodyText.includes("Quick Demo Access") ||
    bodyText.includes("admin@sentinel.io") ||
    bodyText.includes("Password123!") ||
    bodyText.includes("Rahul Sharma")
  ) {
    throw new Error("Demo content found on /login!");
  }
  const emailVal = await page.inputValue("#login-email");
  const pwdVal = await page.inputValue("#login-password");
  if (emailVal !== "" || pwdVal !== "") {
    throw new Error("Login inputs must be empty by default!");
  }
  console.log("1. /login verified clean (no demo content, empty inputs)");

  // Empty submit validation
  await page.click('button[type="submit"]');
  await page.locator('[role="alert"]').first().waitFor({ timeout: 5000 });
  console.log("2. Empty form submission displays clear validation message");

  // Password visibility toggle
  await page.fill("#login-password", "SecretCheck");
  await page.click('button[aria-label="Show password"]');
  const inputType = await page.getAttribute("#login-password", "type");
  if (inputType !== "text") throw new Error("Password visibility toggle failed");
  console.log("3. Password visibility toggle verified");

  // 2. Register real user via API & test duplicate prevention
  const testEmail = `qa.auth.${Date.now()}@company.com`;
  const regRes = await page.evaluate(async (email) => {
    const r = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "QA Enterprise User", email, password: "StrongPass123!" }),
    });
    return { status: r.status, body: await r.json() };
  }, testEmail);
  if (regRes.status !== 201) throw new Error(`Register failed: ${regRes.status}`);
  console.log("4. Real user registered:", regRes.body.user.role);

  const dupRes = await page.evaluate(async (email) => {
    const r = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Dup User", email, password: "StrongPass123!" }),
    });
    return r.status;
  }, testEmail);
  if (dupRes !== 409) throw new Error(`Expected 409 duplicate, got ${dupRes}`);
  console.log("5. Duplicate registration prevented (409)");

  // 3. Logout -> Invalid login -> Valid login
  await page.evaluate(() => fetch("/api/auth/logout", { method: "POST" }));
  const unauthStatus = await page.evaluate(async () => (await fetch("/api/dashboard/summary")).status);
  if (unauthStatus !== 401) throw new Error(`Expected 401 after logout, got ${unauthStatus}`);

  await page.fill("#login-email", testEmail);
  await page.fill("#login-password", "WrongPassword!");
  await page.click('button[type="submit"]');
  await page.locator('[role="alert"]').first().waitFor({ timeout: 5000 });
  console.log("6. Invalid credentials rejected cleanly");

  // 4. Forgot Password & Reset Password flow
  const forgotRes = await page.evaluate(async (email) => {
    const r = await fetch("/api/auth/forgot-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    return { status: r.status, body: await r.json() };
  }, testEmail);
  if (forgotRes.status !== 200 || !forgotRes.body.devResetUrl) {
    throw new Error("Forgot password failed to generate reset link");
  }
  const token = new URLSearchParams(forgotRes.body.devResetUrl.split("?")[1]).get("token");
  const resetRes = await page.evaluate(async (tok) => {
    const r = await fetch("/api/auth/reset-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: tok, password: "NewStrongPass456!" }),
    });
    return r.status;
  }, token);
  if (resetRes !== 200) throw new Error(`Reset password failed: ${resetRes}`);
  console.log("7. Forgot & Reset Password flow verified");

  // 5. Sign in via UI with new password & verify empty states on Home
  await page.fill("#login-email", testEmail);
  await page.fill("#login-password", "NewStrongPass456!");
  await page.click('button[type="submit"]');
  await page.waitForURL(`${BASE}/`, { timeout: 10000 });
  await page.locator("text=Good").first().waitFor({ timeout: 10000 });
  console.log("8. Signed in with new password, session persisted, clean Home loaded");

  await browser.close();
  console.log("ALL REAL AUTHENTICATION TESTS PASSED!");
}

main().catch((e) => {
  console.error("AUTH_E2E_FAILED:", e);
  process.exit(1);
});
