import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function severityBadgeClass(severity: string) {
  switch (severity) {
    case "Critical":
      return "bg-red-500/12 text-red-700 dark:text-red-400 border-red-500/25";
    case "High":
      return "bg-amber-500/12 text-amber-700 dark:text-amber-400 border-amber-500/25";
    case "Medium":
      return "bg-yellow-500/12 text-yellow-700 dark:text-yellow-400 border-yellow-500/25";
    default:
      return "bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 border-emerald-500/25";
  }
}

export function statusBadgeClass(status: string) {
  switch (status) {
    case "Completed":
    case "Resolved":
    case "Approved":
      return "bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 border-emerald-500/25";
    case "Overdue":
    case "Blocked":
    case "At Risk":
    case "Rejected":
      return "bg-red-500/12 text-red-700 dark:text-red-400 border-red-500/25";
    case "Investigating":
    case "Action Required":
    case "Awaiting Approval":
    case "In Progress":
      return "bg-amber-500/12 text-amber-700 dark:text-amber-400 border-amber-500/25";
    default:
      return "bg-zinc-500/12 text-zinc-700 dark:text-zinc-300 border-zinc-500/25";
  }
}
