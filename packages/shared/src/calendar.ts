/** Calendar, recurrence and in-app reminder contracts shared by the API and the web app. */

import type { Actor, ObjectiveStatus, WorkItemStatus } from "./types.js";

export type WeekdayCode = "MO" | "TU" | "WE" | "TH" | "FR" | "SA" | "SU";
export type RecurrenceFrequency = "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";

export interface RecurrenceInput {
  freq: RecurrenceFrequency;
  interval?: number;
  weekdays?: WeekdayCode[];
  monthDay?: number;
  count?: number;
  until?: number;
  /** IANA timezone supplied by the creating client; the server falls back to its business timezone. */
  timezone?: string;
}

type ReminderStatus = "pending" | "read";
export type CalendarScope = "mine" | "all";
export type CalendarEventKind =
  "task" | "recurring" | "checkin" | "objective_due" | "done" | "overdue";

export interface CalendarReminder {
  id: number;
  offsetMinutes: number;
  remindAt: number;
  status: ReminderStatus;
}

export interface CalendarEvent {
  key: string;
  kind: CalendarEventKind;
  id: number;
  title: string;
  at: number;
  allDay: boolean;
  status: WorkItemStatus | ObjectiveStatus;
  owner: Actor | null;
  objectiveId: number | null;
  objectiveTitle: string | null;
  progress: number | null;
  overdue: boolean;
  recurrenceSeriesId: string | null;
  occurrenceAt: number | null;
  reminders: CalendarReminder[];
}

export interface CalendarResponse {
  events: CalendarEvent[];
  overdue: CalendarEvent[];
}

export interface ReminderItem {
  id: number;
  workItemId: number;
  title: string;
  dueAt: number | null;
  remindAt: number;
  offsetMinutes: number;
  status: ReminderStatus;
  objectiveId: number | null;
  taskStatus: WorkItemStatus;
  allDay: boolean;
}

export interface ReminderListResponse {
  items: ReminderItem[];
  dueCount: number;
}
