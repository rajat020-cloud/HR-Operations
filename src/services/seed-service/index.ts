import { addDays, subDays, subHours } from "date-fns";
import {
  User,
  Department,
  Employee,
  WorkflowTemplate,
  Workflow,
  Task,
  TaskDependency,
  Exception,
  Approval,
  Notification,
  AuditLog,
  AIAnalysis,
} from "@/models";
import { hashPassword } from "@/lib/auth";
import { runExceptionScan } from "@/services/exception-engine";
import { recalculateWorkflowDependencies } from "@/services/dependency-engine";

/**
 * Production-facing API routes do NOT auto-seed demonstration data.
 * Demo seeding is isolated strictly to automated tests and development scripts.
 */
export async function ensureSeeded(): Promise<void> {
  return;
}

export async function resetAndSeedDemoData() {
  await Promise.all([
    User.deleteMany({ isDemoData: true }),
    Department.deleteMany({ isDemoData: true }),
    Employee.deleteMany({ isDemoData: true }),
    WorkflowTemplate.deleteMany({ isDemoData: true }),
    Workflow.deleteMany({ isDemoData: true }),
    Task.deleteMany({ isDemoData: true }),
    TaskDependency.deleteMany({ isDemoData: true }),
    Exception.deleteMany({ isDemoData: true }),
    Approval.deleteMany({ isDemoData: true }),
    Notification.deleteMany({ isDemoData: true }),
    AIAnalysis.deleteMany({}),
    AuditLog.deleteMany({}),
  ]);
  return seedDemoData();
}

export async function seedDemoData() {
  const now = new Date();

  // 1. Departments
  const deptsData = [
    { name: "Engineering", code: "ENG", headName: "Arjun Verma", headEmail: "arjun.verma@sentinel.io", slaDefaultHours: 48, description: "Software Engineering & Platform" },
    { name: "Human Resources", code: "HR", headName: "Meera Kapoor", headEmail: "meera.kapoor@sentinel.io", slaDefaultHours: 24, description: "People Operations & Talent" },
    { name: "Finance", code: "FIN", headName: "Suresh Iyer", headEmail: "suresh.iyer@sentinel.io", slaDefaultHours: 48, description: "Payroll, Compliance & Finance" },
    { name: "Marketing", code: "MKT", headName: "Neha Malhotra", headEmail: "neha.malhotra@sentinel.io", slaDefaultHours: 48, description: "Brand & Growth Marketing" },
    { name: "Operations", code: "OPS", headName: "Rohan Kulkarni", headEmail: "rohan.kulkarni@sentinel.io", slaDefaultHours: 36, description: "Workplace & Business Operations" },
    { name: "IT", code: "IT", headName: "Siddharth Rao", headEmail: "siddharth.rao@sentinel.io", slaDefaultHours: 24, description: "Enterprise IT, IAM & Hardware" },
  ];

  const departments = await Department.insertMany(
    deptsData.map((d) => ({ ...d, isDemoData: true }))
  );
  const deptByName = new Map(departments.map((d) => [d.name, d]));

  // 2. Workflow Templates (6 required templates)
  const templates = await WorkflowTemplate.insertMany([
    {
      name: "Standard New Employee Onboarding",
      category: "New Employee Onboarding",
      description: "End-to-end pre-boarding, IT provisioning, hardware allocation, and Day-1 orientation.",
      defaultSlaHours: 120,
      isDemoData: true,
      tasks: [
        { key: "reg", title: "Employee Registration", description: "Create HRIS profile and employment record.", departmentName: "Human Resources", ownerRole: "HR Coordinator", dueOffsetDays: -4, slaHours: 24, isMandatory: true, dependsOnKeys: [] },
        { key: "doc", title: "Document Verification", description: "Verify ID, tax, and background check documents.", departmentName: "Human Resources", ownerRole: "HR Compliance", dueOffsetDays: -2, slaHours: 48, isMandatory: true, dependsOnKeys: ["reg"] },
        { key: "it_acc", title: "IT Account Creation", description: "Provision SSO, email, GitHub, and VPN credentials.", departmentName: "IT", ownerRole: "IT Provisioning", dueOffsetDays: -1, slaHours: 24, isMandatory: true, dependsOnKeys: ["reg"] },
        { key: "laptop", title: "Laptop Allocation", description: "Image and dispatch workstation after IT account setup.", departmentName: "IT", ownerRole: "IT Asset Desk", dueOffsetDays: 0, slaHours: 24, isMandatory: true, dependsOnKeys: ["it_acc"] },
        { key: "tech_ind", title: "Technical Induction", description: "Engineering environment & codebase walkthrough.", departmentName: "Engineering", ownerRole: "Engineering Lead", dueOffsetDays: 1, slaHours: 48, isMandatory: true, dependsOnKeys: ["it_acc"] },
        { key: "mgr_ori", title: "Manager Orientation", description: "1:1 goal alignment and 30-60-90 day plan.", departmentName: "Engineering", ownerRole: "Department Manager", dueOffsetDays: 1, slaHours: 48, isMandatory: true, dependsOnKeys: [] },
      ],
    },
    {
      name: "Enterprise Recruitment Pipeline",
      category: "Recruitment Process",
      description: "Candidate screening, panel interviews, feedback SLA, and offer approval.",
      defaultSlaHours: 96,
      isDemoData: true,
      tasks: [
        { key: "screen", title: "Resume & Recruiter Screening", description: "Initial qualification check.", departmentName: "Human Resources", ownerRole: "Talent Partner", dueOffsetDays: -5, slaHours: 24, isMandatory: true, dependsOnKeys: [] },
        { key: "tech_int", title: "Technical Panel Interview", description: "Conduct structured technical evaluation.", departmentName: "Engineering", ownerRole: "Interview Panel", dueOffsetDays: -3, slaHours: 48, isMandatory: true, dependsOnKeys: ["screen"] },
        { key: "feedback", title: "Interview Feedback Submission", description: "Submit scorecard within 24h SLA.", departmentName: "Engineering", ownerRole: "Hiring Panel Lead", dueOffsetDays: -2, slaHours: 24, isMandatory: true, dependsOnKeys: ["tech_int"] },
        { key: "offer", title: "Offer Package Approval", description: "Finance & HR sign-off on compensation.", departmentName: "Finance", ownerRole: "Finance Controller", dueOffsetDays: 1, slaHours: 24, isMandatory: true, dependsOnKeys: ["feedback"] },
      ],
    },
    {
      name: "Internal Employee Transfer",
      category: "Employee Transfer",
      description: "Cross-department mobility approvals, role handover, and access updates.",
      defaultSlaHours: 72,
      isDemoData: true,
      tasks: [
        { key: "req", title: "Transfer Request Initiation", description: "Log internal mobility request.", departmentName: "Human Resources", ownerRole: "HRBP", dueOffsetDays: -4, slaHours: 24, isMandatory: true, dependsOnKeys: [] },
        { key: "mgr_app", title: "Department Transfer Approval", description: "Release & receiving manager sign-off.", departmentName: "Marketing", ownerRole: "Department Manager", dueOffsetDays: -2, slaHours: 24, isMandatory: true, dependsOnKeys: ["req"] },
        { key: "iam", title: "Role Access Re-provisioning", description: "Update RBAC groups and cost center.", departmentName: "IT", ownerRole: "IT IAM Team", dueOffsetDays: 1, slaHours: 24, isMandatory: true, dependsOnKeys: ["mgr_app"] },
      ],
    },
    {
      name: "Employee Offboarding & Exit",
      category: "Employee Offboarding",
      description: "Exit clearance, asset return, access revocation, and final settlement.",
      defaultSlaHours: 72,
      isDemoData: true,
      tasks: [
        { key: "exit_int", title: "Exit Interview", description: "Conduct structured exit feedback session.", departmentName: "Human Resources", ownerRole: "HRBP", dueOffsetDays: -2, slaHours: 24, isMandatory: true, dependsOnKeys: [] },
        { key: "asset", title: "Laptop & Badge Asset Return", description: "Collect corporate hardware and physical access badge.", departmentName: "IT", ownerRole: "IT Asset Desk", dueOffsetDays: -1, slaHours: 24, isMandatory: true, dependsOnKeys: [] },
        { key: "revoke", title: "SSO & VPN Access Revocation", description: "Deprovision all enterprise accounts.", departmentName: "IT", ownerRole: "IT Security", dueOffsetDays: 0, slaHours: 4, isMandatory: true, dependsOnKeys: ["asset"] },
        { key: "fnf", title: "Full & Final Settlement", description: "Process final payroll clearance.", departmentName: "Finance", ownerRole: "Payroll Lead", dueOffsetDays: 2, slaHours: 48, isMandatory: true, dependsOnKeys: ["asset", "revoke"] },
      ],
    },
    {
      name: "Mandatory Compliance & Security Training",
      category: "Training and Development",
      description: "Annual security, privacy, and workplace compliance certification.",
      defaultSlaHours: 120,
      isDemoData: true,
      tasks: [
        { key: "assign", title: "LMS Course Assignment", description: "Enroll employee in mandatory modules.", departmentName: "Human Resources", ownerRole: "L&D Ops", dueOffsetDays: -7, slaHours: 24, isMandatory: true, dependsOnKeys: [] },
        { key: "complete", title: "Security & POSH Training Completion", description: "Complete modules and pass assessment.", departmentName: "Operations", ownerRole: "Employee", dueOffsetDays: -2, slaHours: 96, isMandatory: true, dependsOnKeys: ["assign"] },
      ],
    },
    {
      name: "Employee Document Verification",
      category: "Employee Document Verification",
      description: "Background verification, tax forms, and statutory compliance.",
      defaultSlaHours: 72,
      isDemoData: true,
      tasks: [
        { key: "collect", title: "Collect Statutory Documents", description: "PAN, Aadhaar/Passport, prior relieving letter.", departmentName: "Human Resources", ownerRole: "HR Ops", dueOffsetDays: -3, slaHours: 48, isMandatory: true, dependsOnKeys: [] },
        { key: "bgv", title: "Background Verification Sign-off", description: "Confirm third-party BGV clearance.", departmentName: "Human Resources", ownerRole: "HR Compliance", dueOffsetDays: 1, slaHours: 48, isMandatory: true, dependsOnKeys: ["collect"] },
      ],
    },
  ]);

  // 3. Employees
  const employees = await Employee.insertMany([
    {
      employeeCode: "EMP-2041",
      name: "Rahul Sharma",
      email: "rahul.sharma@sentinel.io",
      departmentId: deptByName.get("Engineering")!._id,
      managerName: "Arjun Verma",
      roleTitle: "Senior Backend Engineer",
      status: "Pre-Boarding",
      joiningDate: addDays(now, 2),
      location: "Bengaluru / Hybrid",
      isDemoData: true,
    },
    {
      employeeCode: "EMP-2042",
      name: "Priya Nair",
      email: "priya.nair@candidate.io",
      departmentId: deptByName.get("Engineering")!._id,
      managerName: "Arjun Verma",
      roleTitle: "Staff Frontend Engineer (Candidate)",
      status: "Pre-Boarding",
      joiningDate: addDays(now, 14),
      location: "Hyderabad / Remote",
      isDemoData: true,
    },
    {
      employeeCode: "EMP-1892",
      name: "Vikram Desai",
      email: "vikram.desai@sentinel.io",
      departmentId: deptByName.get("Finance")!._id,
      managerName: "Suresh Iyer",
      roleTitle: "Senior Financial Analyst",
      status: "Offboarding",
      joiningDate: subDays(now, 720),
      exitDate: addDays(now, 1),
      location: "Mumbai / Hybrid",
      isDemoData: true,
    },
    {
      employeeCode: "EMP-1940",
      name: "Ananya Iyer",
      email: "ananya.iyer@sentinel.io",
      departmentId: deptByName.get("Marketing")!._id,
      managerName: "Neha Malhotra",
      roleTitle: "Product Marketing Lead",
      status: "Active",
      joiningDate: subDays(now, 400),
      location: "Bengaluru / Hybrid",
      isDemoData: true,
    },
    {
      employeeCode: "EMP-1975",
      name: "Karan Mehta",
      email: "karan.mehta@sentinel.io",
      departmentId: deptByName.get("Operations")!._id,
      managerName: "Rohan Kulkarni",
      roleTitle: "Operations Specialist",
      status: "Active",
      joiningDate: subDays(now, 180),
      location: "Delhi NCR / On-site",
      isDemoData: true,
    },
    {
      employeeCode: "EMP-2010",
      name: "Sneha Reddy",
      email: "sneha.reddy@sentinel.io",
      departmentId: deptByName.get("Human Resources")!._id,
      managerName: "Meera Kapoor",
      roleTitle: "People Operations Specialist",
      status: "Active",
      joiningDate: subDays(now, 90),
      location: "Bengaluru / Hybrid",
      isDemoData: true,
    },
  ]);
  const empByName = new Map(employees.map((e) => [e.name, e]));

  // 4. Demo Users (Password: Password123!)
  const passwordHash = await hashPassword("Password123!");
  await User.insertMany([
    {
      name: "Meera Kapoor",
      email: "admin@sentinel.io",
      passwordHash,
      role: "Admin",
      departmentId: deptByName.get("Human Resources")!._id,
      isDemoData: true,
    },
    {
      name: "Sneha Reddy",
      email: "hr@sentinel.io",
      passwordHash,
      role: "HR Manager",
      departmentId: deptByName.get("Human Resources")!._id,
      employeeId: empByName.get("Sneha Reddy")!._id,
      isDemoData: true,
    },
    {
      name: "Arjun Verma",
      email: "manager@sentinel.io",
      passwordHash,
      role: "Department Manager",
      departmentId: deptByName.get("Engineering")!._id,
      isDemoData: true,
    },
    {
      name: "Rahul Sharma",
      email: "rahul.sharma@sentinel.io",
      passwordHash,
      role: "Employee",
      departmentId: deptByName.get("Engineering")!._id,
      employeeId: empByName.get("Rahul Sharma")!._id,
      isDemoData: true,
    },
  ]);

  // 5. Scenario 1: Rahul Sharma Onboarding (Signature Scenario)
  const rahul = empByName.get("Rahul Sharma")!;
  const rahulWf = await Workflow.create({
    title: "Rahul Sharma — Engineering Onboarding",
    category: "New Employee Onboarding",
    templateId: templates[0]._id,
    employeeId: rahul._id,
    departmentId: deptByName.get("Engineering")!._id,
    ownerName: "Meera Kapoor",
    status: "At Risk",
    priority: "Critical",
    startDate: subDays(now, 5),
    targetDate: rahul.joiningDate,
    slaHours: 120,
    progress: 33,
    isDemoData: true,
  });

  const rahulTasks = await Task.insertMany([
    {
      workflowId: rahulWf._id,
      employeeId: rahul._id,
      departmentId: deptByName.get("Human Resources")!._id,
      ownerName: "Sneha Reddy",
      title: "Registration",
      description: "HRIS profile creation and offer acceptance verification.",
      status: "Completed",
      priority: "High",
      dueDate: subDays(now, 3),
      completedAt: subDays(now, 3),
      slaHours: 24,
      isMandatory: true,
      orderIndex: 0,
      isDemoData: true,
    },
    {
      workflowId: rahulWf._id,
      employeeId: rahul._id,
      departmentId: deptByName.get("Human Resources")!._id,
      ownerName: "Sneha Reddy",
      title: "Document Verification",
      description: "Verify identity, PAN, and previous employment records.",
      status: "Completed",
      priority: "High",
      dueDate: subDays(now, 2),
      completedAt: subDays(now, 2),
      slaHours: 48,
      isMandatory: true,
      orderIndex: 1,
      isDemoData: true,
    },
    {
      workflowId: rahulWf._id,
      employeeId: rahul._id,
      departmentId: deptByName.get("IT")!._id,
      ownerName: "Siddharth Rao",
      title: "IT Account Creation",
      description: "Provision corporate Google Workspace, SSO, GitHub Enterprise, and VPN.",
      status: "Overdue",
      priority: "Critical",
      dueDate: subHours(now, 18),
      slaHours: 24,
      isMandatory: true,
      orderIndex: 2,
      isDemoData: true,
    },
    {
      workflowId: rahulWf._id,
      employeeId: rahul._id,
      departmentId: deptByName.get("IT")!._id,
      ownerName: "IT Asset Desk",
      title: "Laptop Allocation",
      description: "Configure MacBook Pro M4 and enroll in MDM.",
      status: "Blocked",
      priority: "High",
      dueDate: addDays(now, 1),
      slaHours: 24,
      isMandatory: true,
      orderIndex: 3,
      blockedReason: "Waiting on: IT Account Creation",
      isDemoData: true,
    },
    {
      workflowId: rahulWf._id,
      employeeId: rahul._id,
      departmentId: deptByName.get("Engineering")!._id,
      ownerName: "Arjun Verma",
      title: "Technical Induction",
      description: "Architecture overview, repo access, and local dev environment setup.",
      status: "Blocked",
      priority: "High",
      dueDate: addDays(now, 2),
      slaHours: 48,
      isMandatory: true,
      orderIndex: 4,
      blockedReason: "Waiting on: IT Account Creation",
      isDemoData: true,
    },
    {
      workflowId: rahulWf._id,
      employeeId: rahul._id,
      departmentId: deptByName.get("Engineering")!._id,
      ownerName: "Arjun Verma",
      title: "Manager Orientation",
      description: "First-day welcome, team intro, and 30-60-90 day goals.",
      status: "Pending",
      priority: "Medium",
      dueDate: addDays(now, 2),
      slaHours: 48,
      isMandatory: true,
      orderIndex: 5,
      isDemoData: true,
    },
  ]);

  await TaskDependency.insertMany([
    {
      workflowId: rahulWf._id,
      sourceTaskId: rahulTasks[0]._id,
      targetTaskId: rahulTasks[1]._id,
      dependencyType: "blocking",
      isDemoData: true,
    },
    {
      workflowId: rahulWf._id,
      sourceTaskId: rahulTasks[2]._id,
      targetTaskId: rahulTasks[3]._id,
      dependencyType: "blocking",
      isDemoData: true,
    },
    {
      workflowId: rahulWf._id,
      sourceTaskId: rahulTasks[2]._id,
      targetTaskId: rahulTasks[4]._id,
      dependencyType: "blocking",
      isDemoData: true,
    },
  ]);

  // 6. Scenario 2: Recruitment Interview Feedback Overdue (Priya Nair)
  const priya = empByName.get("Priya Nair")!;
  const recWf = await Workflow.create({
    title: "Priya Nair — Staff Frontend Recruitment",
    category: "Recruitment Process",
    templateId: templates[1]._id,
    employeeId: priya._id,
    departmentId: deptByName.get("Engineering")!._id,
    ownerName: "Meera Kapoor",
    status: "At Risk",
    priority: "High",
    startDate: subDays(now, 7),
    targetDate: addDays(now, 3),
    slaHours: 96,
    progress: 50,
    isDemoData: true,
  });

  const recTasks = await Task.insertMany([
    {
      workflowId: recWf._id,
      employeeId: priya._id,
      departmentId: deptByName.get("Human Resources")!._id,
      ownerName: "Sneha Reddy",
      title: "Recruiter Screening",
      status: "Completed",
      priority: "Medium",
      dueDate: subDays(now, 5),
      completedAt: subDays(now, 5),
      slaHours: 24,
      isMandatory: true,
      orderIndex: 0,
      isDemoData: true,
    },
    {
      workflowId: recWf._id,
      employeeId: priya._id,
      departmentId: deptByName.get("Engineering")!._id,
      ownerName: "Arjun Verma",
      title: "System Design Interview",
      status: "Completed",
      priority: "High",
      dueDate: subDays(now, 3),
      completedAt: subDays(now, 3),
      slaHours: 48,
      isMandatory: true,
      orderIndex: 1,
      isDemoData: true,
    },
    {
      workflowId: recWf._id,
      employeeId: priya._id,
      departmentId: deptByName.get("Engineering")!._id,
      ownerName: "Arjun Verma",
      title: "Interview Feedback Submission",
      description: "Submit structured panel scorecard to unblock offer decision.",
      status: "Overdue",
      priority: "High",
      dueDate: subDays(now, 1),
      slaHours: 24,
      isMandatory: true,
      orderIndex: 2,
      isDemoData: true,
    },
    {
      workflowId: recWf._id,
      employeeId: priya._id,
      departmentId: deptByName.get("Finance")!._id,
      ownerName: "Suresh Iyer",
      title: "Offer Compensation Approval",
      status: "Blocked",
      priority: "High",
      dueDate: addDays(now, 2),
      slaHours: 24,
      isMandatory: true,
      orderIndex: 3,
      blockedReason: "Waiting on: Interview Feedback Submission",
      isDemoData: true,
    },
  ]);

  await TaskDependency.insertMany([
    { workflowId: recWf._id, sourceTaskId: recTasks[2]._id, targetTaskId: recTasks[3]._id, dependencyType: "blocking", isDemoData: true },
  ]);

  // 7. Scenario 3: Employee Offboarding Asset Return Pending (Vikram Desai)
  const vikram = empByName.get("Vikram Desai")!;
  const offWf = await Workflow.create({
    title: "Vikram Desai — Finance Offboarding",
    category: "Employee Offboarding",
    templateId: templates[3]._id,
    employeeId: vikram._id,
    departmentId: deptByName.get("Finance")!._id,
    ownerName: "Meera Kapoor",
    status: "At Risk",
    priority: "Critical",
    startDate: subDays(now, 5),
    targetDate: vikram.exitDate!,
    slaHours: 72,
    progress: 25,
    isDemoData: true,
  });

  const offTasks = await Task.insertMany([
    {
      workflowId: offWf._id,
      employeeId: vikram._id,
      departmentId: deptByName.get("Human Resources")!._id,
      ownerName: "Sneha Reddy",
      title: "Exit Interview",
      status: "Completed",
      priority: "Medium",
      dueDate: subDays(now, 2),
      completedAt: subDays(now, 2),
      slaHours: 24,
      isMandatory: true,
      orderIndex: 0,
      isDemoData: true,
    },
    {
      workflowId: offWf._id,
      employeeId: vikram._id,
      departmentId: deptByName.get("IT")!._id,
      ownerName: "Siddharth Rao",
      title: "Laptop & Security Badge Return",
      description: "Collect assigned laptop and building access card.",
      status: "Overdue",
      priority: "Critical",
      dueDate: subHours(now, 12),
      slaHours: 24,
      isMandatory: true,
      orderIndex: 1,
      isDemoData: true,
    },
    {
      workflowId: offWf._id,
      employeeId: vikram._id,
      departmentId: deptByName.get("Finance")!._id,
      ownerName: "Suresh Iyer",
      title: "Full & Final Payroll Clearance",
      status: "Blocked",
      priority: "High",
      dueDate: addDays(now, 1),
      slaHours: 24,
      isMandatory: true,
      orderIndex: 2,
      blockedReason: "Waiting on: Laptop & Security Badge Return",
      isDemoData: true,
    },
  ]);

  await TaskDependency.insertMany([
    { workflowId: offWf._id, sourceTaskId: offTasks[1]._id, targetTaskId: offTasks[2]._id, dependencyType: "blocking", isDemoData: true },
  ]);

  // 8. Scenario 4: Employee Transfer Approval Delayed (Ananya Iyer)
  const ananya = empByName.get("Ananya Iyer")!;
  const transWf = await Workflow.create({
    title: "Ananya Iyer — Cross-Department Transfer",
    category: "Employee Transfer",
    templateId: templates[2]._id,
    employeeId: ananya._id,
    departmentId: deptByName.get("Marketing")!._id,
    ownerName: "Neha Malhotra",
    status: "At Risk",
    priority: "High",
    startDate: subDays(now, 4),
    targetDate: addDays(now, 3),
    slaHours: 72,
    progress: 33,
    isDemoData: true,
  });

  await Task.insertMany([
    {
      workflowId: transWf._id,
      employeeId: ananya._id,
      departmentId: deptByName.get("Human Resources")!._id,
      ownerName: "Sneha Reddy",
      title: "Transfer Request Logged",
      status: "Completed",
      priority: "Medium",
      dueDate: subDays(now, 3),
      completedAt: subDays(now, 3),
      slaHours: 24,
      isMandatory: true,
      orderIndex: 0,
      isDemoData: true,
    },
    {
      workflowId: transWf._id,
      employeeId: ananya._id,
      departmentId: deptByName.get("Marketing")!._id,
      ownerName: "Neha Malhotra",
      title: "Transfer Budget & Headcount Approval",
      status: "Overdue",
      priority: "High",
      dueDate: subDays(now, 1),
      slaHours: 24,
      isMandatory: true,
      requiresApproval: true,
      approvalStatus: "Pending",
      orderIndex: 1,
      isDemoData: true,
    },
  ]);

  // Pending Approval > 24h to trigger Approval Bottleneck rule
  await Approval.create({
    workflowId: transWf._id,
    requestedByName: "Sneha Reddy",
    approverRole: "Department Manager",
    actionType: "Workflow Override",
    title: "Ananya Iyer Transfer Cost-Center Sign-Off",
    description: "Approve marketing headcount transfer and cost-center migration for Ananya Iyer.",
    status: "Pending",
    createdAt: subHours(now, 36),
    updatedAt: subHours(now, 36),
    isDemoData: true,
  });

  // 9. Scenario 5: Training Completion Overdue (Karan Mehta)
  const karan = empByName.get("Karan Mehta")!;
  const trainWf = await Workflow.create({
    title: "Karan Mehta — Q4 Security & Compliance Training",
    category: "Training and Development",
    templateId: templates[4]._id,
    employeeId: karan._id,
    departmentId: deptByName.get("Operations")!._id,
    ownerName: "Rohan Kulkarni",
    status: "At Risk",
    priority: "Medium",
    startDate: subDays(now, 10),
    targetDate: subDays(now, 1),
    slaHours: 120,
    progress: 50,
    isDemoData: true,
  });

  await Task.insertMany([
    {
      workflowId: trainWf._id,
      employeeId: karan._id,
      departmentId: deptByName.get("Human Resources")!._id,
      ownerName: "Sneha Reddy",
      title: "LMS Compliance Enrollment",
      status: "Completed",
      priority: "Low",
      dueDate: subDays(now, 8),
      completedAt: subDays(now, 8),
      slaHours: 24,
      isMandatory: true,
      orderIndex: 0,
      isDemoData: true,
    },
    {
      workflowId: trainWf._id,
      employeeId: karan._id,
      departmentId: deptByName.get("Operations")!._id,
      ownerName: "Karan Mehta",
      title: "SOC2 & Workplace Safety Certification",
      status: "Overdue",
      priority: "Medium",
      dueDate: subDays(now, 2),
      slaHours: 96,
      isMandatory: true,
      orderIndex: 1,
      isDemoData: true,
    },
  ]);

  // 10. Completed workflow & historical resolved exceptions (so Analytics & Average Resolution Time are real DB calculations)
  const sneha = empByName.get("Sneha Reddy")!;
  const completedWf = await Workflow.create({
    title: "Sneha Reddy — HR Onboarding",
    category: "New Employee Onboarding",
    employeeId: sneha._id,
    departmentId: deptByName.get("Human Resources")!._id,
    ownerName: "Meera Kapoor",
    status: "Completed",
    priority: "Medium",
    startDate: subDays(now, 14),
    targetDate: subDays(now, 7),
    completedAt: subDays(now, 7),
    slaHours: 120,
    progress: 100,
    isDemoData: true,
  });

  await Task.create({
    workflowId: completedWf._id,
    employeeId: sneha._id,
    departmentId: deptByName.get("Human Resources")!._id,
    ownerName: "Meera Kapoor",
    title: "HRIS & Policy Sign-off",
    status: "Completed",
    priority: "Medium",
    dueDate: subDays(now, 8),
    completedAt: subDays(now, 8),
    slaHours: 24,
    isMandatory: true,
    orderIndex: 0,
    isDemoData: true,
  });

  await Exception.insertMany([
    {
      exceptionCode: "EXC-0997",
      fingerprint: "demo-resolved-1",
      title: "Sneha Reddy: Document Verification delayed",
      description: "Prior employment certificate was pending upload.",
      category: "Missing documentation",
      severity: "Medium",
      status: "Resolved",
      riskScore: 48,
      riskBreakdown: {
        businessImpact: 18,
        deadlineProximity: 15,
        blockedDependenciesCount: 0,
        workflowCriticality: 10,
        slaBreached: false,
        weights: { businessImpact: 25, deadlineProximity: 25, blockedDependencies: 25, workflowCriticality: 15, slaBreach: 10 },
      },
      rootCause: "Candidate awaited relieving letter from previous employer.",
      affectedWorkflowId: completedWf._id,
      affectedEmployeeId: sneha._id,
      responsibleDepartmentId: deptByName.get("Human Resources")!._id,
      responsibleOwnerName: "Meera Kapoor",
      detectedAt: subDays(now, 11),
      resolvedAt: subDays(now, 10),
      recommendedResolution: "Verify provisional acceptance letter.",
      resolutionNotes: "Provisional letter verified and cleared.",
      isDemoData: true,
    },
    {
      exceptionCode: "EXC-0998",
      fingerprint: "demo-resolved-2",
      title: "Engineering Panel: Interview scorecard SLA warning",
      description: "Panel feedback approached 24h limit.",
      category: "Interview feedback delays",
      severity: "High",
      status: "Resolved",
      riskScore: 66,
      riskBreakdown: {
        businessImpact: 20,
        deadlineProximity: 22,
        blockedDependenciesCount: 1,
        workflowCriticality: 14,
        slaBreached: true,
        weights: { businessImpact: 25, deadlineProximity: 25, blockedDependencies: 25, workflowCriticality: 15, slaBreach: 10 },
      },
      rootCause: "Interviewer was travelling without mobile ATS access.",
      responsibleDepartmentId: deptByName.get("Engineering")!._id,
      responsibleOwnerName: "Arjun Verma",
      detectedAt: subDays(now, 6),
      resolvedAt: subHours(subDays(now, 5), 6),
      recommendedResolution: "Send reminder to panel lead.",
      resolutionNotes: "Scorecard submitted after escalation.",
      isDemoData: true,
    },
  ]);

  // Recalculate & Run Exception Detection Engine on all seeded workflows
  for (const wf of [rahulWf, recWf, offWf, transWf, trainWf]) {
    await recalculateWorkflowDependencies(wf._id);
  }
  const scanResult = await runExceptionScan({ actorName: "Sentinel Demo Seeder" });

  return {
    departments: departments.length,
    employees: employees.length,
    templates: templates.length,
    scanResult,
  };
}
