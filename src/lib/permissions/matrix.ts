import type { UserRole } from "@/models/User";

export type SectionKey =
  | "home"
  | "issues"
  | "employees"
  | "recruitment"
  | "onboarding"
  | "requests"
  | "tasks"
  | "dependencies"
  | "reports"
  | "copilot"
  | "notifications"
  | "help"
  | "settings";

export type ActionKey =
  | "scan_issues"
  | "resolve_issues"
  | "assign_issues"
  | "manage_employees"
  | "manage_workflows"
  | "view_recruitment"
  | "manage_dependencies"
  | "approve_requests"
  | "submit_requests"
  | "view_reports"
  | "view_audit_logs"
  | "manage_users";

export interface RolePolicy {
  sections: SectionKey[];
  actions: ActionKey[];
}

export const ROLE_POLICIES: Record<UserRole, RolePolicy> = {
  Admin: {
    sections: [
      "home",
      "issues",
      "employees",
      "recruitment",
      "onboarding",
      "requests",
      "tasks",
      "dependencies",
      "reports",
      "copilot",
      "notifications",
      "help",
      "settings",
    ],
    actions: [
      "scan_issues",
      "resolve_issues",
      "assign_issues",
      "manage_employees",
      "manage_workflows",
      "view_recruitment",
      "manage_dependencies",
      "approve_requests",
      "submit_requests",
      "view_reports",
      "view_audit_logs",
      "manage_users",
    ],
  },
  "HR Manager": {
    sections: [
      "home",
      "issues",
      "employees",
      "recruitment",
      "onboarding",
      "requests",
      "tasks",
      "dependencies",
      "reports",
      "copilot",
      "notifications",
      "help",
      "settings",
    ],
    actions: [
      "scan_issues",
      "resolve_issues",
      "assign_issues",
      "manage_employees",
      "manage_workflows",
      "view_recruitment",
      "manage_dependencies",
      "approve_requests",
      "submit_requests",
      "view_reports",
      "view_audit_logs",
    ],
  },
  "Department Manager": {
    sections: [
      "home",
      "issues",
      "employees",
      "onboarding",
      "requests",
      "tasks",
      "dependencies",
      "reports",
      "copilot",
      "notifications",
      "help",
      "settings",
    ],
    actions: [
      "scan_issues",
      "resolve_issues",
      "assign_issues",
      "manage_workflows",
      "manage_dependencies",
      "approve_requests",
      "submit_requests",
      "view_reports",
    ],
  },
  Employee: {
    sections: [
      "home",
      "onboarding",
      "requests",
      "tasks",
      "copilot",
      "notifications",
      "help",
      "settings",
    ],
    actions: ["submit_requests"],
  },
};

export function hasPermission(role: UserRole | undefined, action: ActionKey): boolean {
  if (!role) return false;
  return ROLE_POLICIES[role]?.actions.includes(action) ?? false;
}

export function canAccessSection(role: UserRole | undefined, section: SectionKey): boolean {
  if (!role) return false;
  return ROLE_POLICIES[role]?.sections.includes(section) ?? false;
}

export function canPerformAction(role: UserRole | undefined, action: ActionKey): boolean {
  return hasPermission(role, action);
}

export function getSectionForPath(pathname: string, categoryParam?: string | null): SectionKey {
  if (pathname === "/") return "home";
  if (pathname.startsWith("/exceptions")) return "issues";
  if (pathname.startsWith("/team")) return "employees";
  if (pathname.startsWith("/workflows")) {
    if (categoryParam === "Recruitment Process") return "recruitment";
    return "onboarding";
  }
  if (pathname.startsWith("/action-center")) return "tasks";
  if (pathname.startsWith("/dependency-map")) return "dependencies";
  if (pathname.startsWith("/analytics")) return "reports";
  if (pathname.startsWith("/copilot")) return "copilot";
  if (pathname.startsWith("/notifications")) return "notifications";
  if (pathname.startsWith("/help")) return "help";
  if (pathname.startsWith("/settings")) return "settings";
  return "home";
}
