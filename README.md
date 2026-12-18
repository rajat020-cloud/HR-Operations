# PeopleOps Sentinel

**Detect. Understand. Resolve.**

PeopleOps Sentinel is an AI-powered HR Exception Detection, Dependency Intelligence & Autonomous Resolution Platform built with Next.js App Router, TypeScript, Tailwind CSS, MongoDB/Mongoose, React Flow, Recharts, and the Google Gemini SDK.

## Core Capabilities

1. **AI Operations Command Center (`/`)**: Real-time KPIs calculated from MongoDB records, transparent Operational Health Score, Operational Bottleneck Trends (Recharts), Priority Exceptions queue, and AI Daily Briefing.
2. **HR Exception Radar (`/exceptions`)**: Deterministic rules engine detecting overdue tasks, root dependency blockers, joining/exit date risks, and pending approval bottlenecks across 10 HR exception categories, with duplicate prevention (`fingerprint`) and an explainable Operational Risk Score (0–100).
3. **Dependency Intelligence Engine (`/dependency-map`)**: Directed acyclic graph (DAG) powered by React Flow (`@xyflow/react`) that identifies original root blockers, highlights downstream cascade impact, prevents circular dependencies, and automatically unblocks dependent tasks when prerequisites are completed.
4. **AI Root Cause Analyser & HR Copilot (`/copilot`)**: Server-side `@google/genai` integration with Zod-validated structured JSON output, RBAC-enforced internal tools, and a deterministic rule-based fallback engine when `GEMINI_API_KEY` is not configured or unavailable.
5. **Action & Approval Center (`/action-center`)**: Human-in-the-loop governance for sensitive escalations, reassignments, resolutions, and full audit logging.
6. **HR Workflow Builder (`/workflows`)**: Launch dependency-aware workflows from 6 enterprise templates with automatic task creation and exception scanning.
7. **Analytics (`/analytics`), Notifications (`/notifications`), and Settings (`/settings`)**: Department SLA matrix, resolution time trends, deduplicated multi-tier escalation alerts, and demo data reset controls.

## Local Setup

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure environment variables**:
   Copy `.env.example` to `.env.local` and configure:
   ```env
   MONGODB_URI=mongodb://127.0.0.1:27017/peopleops-sentinel
   ALLOW_MEMORY_DB=true
   GEMINI_API_KEY=your_google_gemini_api_key
   AUTH_SECRET=your_32_char_random_secret
   NEXTAUTH_URL=http://localhost:3000
   ```
   > **Note**: If `ALLOW_MEMORY_DB=true` is set in local development and no local `mongod` is running, the server automatically starts an in-memory MongoDB instance (`mongodb-memory-server`) so you can run and demonstrate the app immediately. For persistent storage, set `MONGODB_URI` to a local MongoDB or MongoDB Atlas connection string and set `ALLOW_MEMORY_DB=false`.

3. **Run the development server**:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000). On first boot, demonstration data (including the **Rahul Sharma** onboarding blocker scenario) is automatically seeded.

## Demonstration Accounts

Password for all demo accounts: `Password123!`

| Role | Email | Access Scope |
| --- | --- | --- |
| Admin | `admin@sentinel.io` | Full organization control & demo reset |
| HR Manager | `hr@sentinel.io` | Organization-wide workflows, exceptions & approvals |
| Department Manager | `manager@sentinel.io` | Engineering department workflows & exceptions |
| Employee | `rahul.sharma@sentinel.io` | Own onboarding workflow & tasks |

## Running Tests

```bash
npx vitest run
```

## Deploying to Vercel

1. Provision a **MongoDB Atlas** cluster and obtain your `MONGODB_URI` connection string.
2. Obtain a **Google Gemini API key** from Google AI Studio (`GEMINI_API_KEY`).
3. Import the repository into Vercel and set `MONGODB_URI`, `GEMINI_API_KEY`, `AUTH_SECRET`, `NEXTAUTH_URL`, and `ALLOW_MEMORY_DB=false` in Vercel Project Environment Variables.
4. Deploy (`next build` + `next start`).
