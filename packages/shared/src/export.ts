import type {
  Activity,
  CheckIn,
  Comment,
  Objective,
  ProjectMember,
  ProjectSummary,
  WorkItem,
  Worklog,
} from "./types.js";

export interface ExportPayload {
  schemaVersion: 1;
  exportedAt: string;
  project: ProjectSummary;
  members: ProjectMember[];
  objectives: Objective[];
  workItems: WorkItem[];
  checkIns: CheckIn[];
  comments: Comment[];
  worklogs: Worklog[];
  activities: Activity[];
  recurringSeries: ExportRecurringSeries[];
  reminders: ExportReminder[];
}

export interface ExportRecurringSeries {
  id: string;
  objectiveId: number | null;
  title: string;
  description: string | null;
  ownerId: string | null;
  rrule: string;
  timezone: string;
  dtstart: number;
  allDay: boolean;
  reminderOffsetsMinutes: number[];
  active: boolean;
  materializedUntil: number;
  createdBy: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface ExportReminder {
  id: number;
  workItemId: number;
  userId: string;
  offsetMinutes: number;
  remindAt: number;
  status: "pending" | "read";
  createdAt: number;
  updatedAt: number;
}
