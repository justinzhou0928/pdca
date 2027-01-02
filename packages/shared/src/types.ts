/** Cross-runtime contracts for PDCA v2. Domain ids are database-generated numbers except projects. */

import type { RecurrenceInput } from "./calendar.js";

export type ProjectRole = "owner" | "editor" | "viewer";
export type ProjectVisibility = "private" | "shared";

export interface Actor {
  id: string;
  name: string;
  email: string;
}

export interface ProjectSummary {
  id: string;
  name: string;
  visibility: ProjectVisibility;
  role: ProjectRole;
  ownerId: string;
  memberCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface ProjectMember {
  id: string;
  email: string;
  role: ProjectRole;
  userId: string | null;
  createdAt: number;
  /** Only returned when an invitation is (re)generated; never included in project detail. */
  inviteToken?: string;
}

export interface ProjectDetail {
  project: ProjectSummary;
  members: ProjectMember[];
}

export type ObjectiveStatus = "on_track" | "caution" | "off_track" | "achieved" | "cancelled";
export type ObjectivePriority = "p1" | "p2" | "p3";
export type MetricDirection = "lower_is_better" | "higher_is_better";
type ObjectiveProgressSource = "metric" | "work_items";

export interface ObjectiveMetric {
  name: string;
  unit: string | null;
  direction: MetricDirection;
  baseline: number;
  target: number;
  current: number;
}

export interface ObjectiveProgress {
  percent: number;
  source: ObjectiveProgressSource;
}

/** Base objective shape; summaries additionally carry actors, latest check-in and work progress. */
export interface Objective {
  id: number;
  title: string;
  description: string | null;
  successCriteria: string;
  priority: ObjectivePriority;
  ownerId: string;
  reviewerId: string | null;
  dueAt: number | null;
  nextCheckAt: number | null;
  /** Recurring check-in cadence in days. A submitted check-in schedules the next one. */
  checkinCadenceDays: number;
  status: ObjectiveStatus;
  closedAt: number | null;
  metric: ObjectiveMetric | null;
  createdBy: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface WorkCounts {
  done: number;
  total: number;
}

export interface ObjectiveSummary extends Objective {
  owner: Actor | null;
  reviewer: Actor | null;
  latestCheck: CheckIn | null;
  /** Task created from the latest check-in's next step, when one exists. */
  latestFollowUp: WorkItem | null;
  workCounts: WorkCounts;
  /** Active recurring series in this objective; closing the objective deactivates them. */
  activeSeriesCount: number;
  progress: ObjectiveProgress;
}

export interface ObjectiveDetail extends ObjectiveSummary {
  closedBy: Actor | null;
  retrospective: string | null;
}

export type CheckInStatus = "on_track" | "caution" | "off_track";
export type CheckInDecision = "continue" | "adjust" | "complete" | "stop";

export interface CheckIn {
  id: number;
  objectiveId: number;
  status: CheckInStatus;
  result: string;
  blockers: string | null;
  nextStep: string | null;
  decision: CheckInDecision;
  metricValue: number | null;
  workDone: number;
  workTotal: number;
  retrospective: string | null;
  createdBy: Actor | null;
  createdAt: number;
}

export type WorkItemStatus = "todo" | "doing" | "done" | "cancelled";

export interface WorkItem {
  id: number;
  objectiveId: number | null;
  parentId: number | null;
  title: string;
  description: string | null;
  status: WorkItemStatus;
  ownerId: string | null;
  owner: Actor | null;
  dueAt: number | null;
  allDay: boolean;
  reminderOffsetsMinutes: number[];
  recurrenceSeriesId: string | null;
  occurrenceAt: number | null;
  position: number;
  originCheckInId: number | null;
  completedAt: number | null;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface WorkItemNode extends WorkItem {
  children: WorkItemNode[];
}

export interface RecurringSeriesDetail {
  id: string;
  objectiveId: number | null;
  title: string;
  description: string | null;
  ownerId: string | null;
  dueAt: number;
  allDay: boolean;
  reminderOffsetsMinutes: number[];
  timezone: string;
  active: boolean;
}

export interface UpdateRecurringSeriesInput {
  title?: string;
  description?: string | null;
  ownerId?: string;
  reminderOffsetsMinutes?: number[];
}

export interface RecurringSeriesMutation {
  updatedCount?: number;
  cancelledCount?: number;
  active?: boolean;
}

export interface Comment {
  id: number;
  objectiveId: number;
  body: string;
  author: Actor | null;
  createdAt: number;
  updatedAt: number;
}

export interface Worklog {
  id: number;
  workItemId: number;
  minutes: number;
  note: string | null;
  occurredAt: number;
  author: Actor | null;
  createdAt: number;
}

export type ActivityKind =
  | "objective.created"
  | "objective.updated"
  | "objective.reopened"
  | "objective.closed"
  | "check_in.created"
  | "work_item.created"
  | "work_item.updated"
  | "work_item.status_changed"
  | "work_item.reordered"
  | "comment.created"
  | "worklog.created";

export interface Activity {
  id: number;
  kind: ActivityKind;
  objectiveId: number | null;
  workItemId: number | null;
  actor: Actor | null;
  /** Structured event data used by clients to render the event in the viewer's language. */
  data: Record<string, unknown>;
  summary: string;
  detail: string | null;
  createdAt: number;
}

export interface ObjectiveActivityPage {
  comments: Comment[];
  activities: Activity[];
}

export interface TodayDashboard {
  date: string;
  workItems: WorkItem[];
  checkIns: ObjectiveSummary[];
}

export interface WeeklyDashboard {
  week: string;
  period: { from: number; to: number };
  pendingCheckIns: ObjectiveSummary[];
  completedCheckIns: Array<{ checkIn: CheckIn; objective: ObjectiveSummary }>;
  followUps: WorkItem[];
  counts: {
    pendingChecks: number;
    completedChecks: number;
    followUps: number;
  };
}

/* ------------------------------ request inputs ------------------------------ */

export interface ObjectiveMetricInput {
  name: string;
  unit?: string | null;
  direction: MetricDirection;
  baseline: number;
  target: number;
  current: number;
}

export interface CreateObjectiveInput {
  title: string;
  description?: string | null;
  successCriteria: string;
  priority?: ObjectivePriority;
  ownerId?: string;
  reviewerId?: string | null;
  dueAt?: number | null;
  nextCheckAt?: number | null;
  checkinCadenceDays?: number;
  metric?: ObjectiveMetricInput | null;
}

export interface UpdateObjectiveInput {
  title?: string;
  description?: string | null;
  successCriteria?: string;
  priority?: ObjectivePriority;
  ownerId?: string;
  reviewerId?: string | null;
  dueAt?: number | null;
  nextCheckAt?: number | null;
  checkinCadenceDays?: number;
  metric?: ObjectiveMetricInput | null;
}

export interface CreateCheckInInput {
  /** Client-generated UUID used to make retries idempotent. */
  clientRequestId: string;
  status: CheckInStatus;
  result: string;
  blockers?: string | null;
  nextStep?: string | null;
  decision: CheckInDecision;
  metricValue?: number | null;
  /** Required when decision = complete. */
  retrospective?: string | null;
  /** When present, create a follow-up WorkItem from nextStep. */
  createFollowUp?: boolean;
  followUpOwnerId?: string | null;
  followUpDueAt?: number | null;
}

export interface CheckInResult {
  checkIn: CheckIn;
  objective: ObjectiveSummary;
  followUp: WorkItem | null;
}

export interface CreateWorkItemInput {
  title: string;
  description?: string | null;
  parentId?: number | null;
  ownerId?: string | null;
  dueAt?: number | null;
  allDay?: boolean;
  reminderOffsetsMinutes?: number[];
  recurrence?: RecurrenceInput | null;
  status?: WorkItemStatus;
}

export interface UpdateWorkItemInput {
  title?: string;
  description?: string | null;
  status?: WorkItemStatus;
  ownerId?: string | null;
  dueAt?: number | null;
  allDay?: boolean;
  reminderOffsetsMinutes?: number[];
}

export interface ReorderWorkItemsInput {
  objectiveId: number | null;
  parentId: number | null;
  orderedIds: number[];
}

export interface CreateWorklogInput {
  minutes: number;
  note?: string | null;
  occurredAt?: number;
}

/** Runtime mode reported by the server before authentication. */
export interface RuntimeStatus {
  setupRequired: boolean;
  desktop: boolean;
  /** Present while the setup handler is mounted, before the normal application starts. */
  setupStage?: "database" | "admin";
  /** Instance default when browser and stored preferences do not match a supported locale. */
  defaultLocale?: "zh-CN" | "en";
  /** Desktop-only absolute data directory, used by the local data & backup dialog. */
  dataDir?: string;
  /** Desktop-only log directory. */
  logDir?: string;
}

/* ------------------------------ platform admin ------------------------------ */

export interface AdminOverview {
  users: number;
  projects: number;
  sharedProjects: number;
  archivedProjects: number;
}

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: string | null;
  projectCount: number;
  createdAt: number;
}

export interface AdminProject {
  id: string;
  name: string;
  ownerEmail: string;
  visibility: ProjectVisibility;
  memberCount: number;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface OwnershipTransferInvitation {
  id: string;
  projectId: string;
  projectName: string;
  targetUserId: string;
  targetEmail: string;
  expiresAt: number;
  token: string;
}

export interface AdminAuditEntry {
  id: number;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  detail: unknown;
  createdAt: number;
}
