import { z } from "zod";
import { recurrenceInputSchema, reminderOffsetsSchema } from "../calendar/schemas.js";
import {
  emptyToUndefined,
  idSchema,
  optionalText,
  requiredText,
  timestampSchema,
} from "../../infra/validation.js";

const statusSchema = z.enum(["todo", "doing", "done", "cancelled"]);

export const createWorkItemSchema = z.object({
  title: requiredText("任务标题", 200),
  description: optionalText(4000),
  parentId: idSchema.nullable().optional(),
  ownerId: z.string().trim().min(1).max(100).nullable().optional(),
  dueAt: timestampSchema.optional(),
  allDay: z.boolean().optional(),
  reminderOffsetsMinutes: reminderOffsetsSchema.optional(),
  recurrence: recurrenceInputSchema.nullable().optional(),
  status: statusSchema.optional(),
});

export const createGlobalWorkItemSchema = createWorkItemSchema.extend({
  objectiveId: idSchema.nullable().optional(),
});

export const updateWorkItemSchema = z
  .object({
    title: requiredText("任务标题", 200),
    description: optionalText(4000),
    status: statusSchema,
    ownerId: z.string().trim().min(1).max(100).nullable(),
    dueAt: timestampSchema,
    allDay: z.boolean(),
    reminderOffsetsMinutes: reminderOffsetsSchema,
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: "至少提供一个要更新的字段" });

export const updateRecurringSeriesSchema = z
  .object({
    title: requiredText("任务标题", 200),
    description: optionalText(4000),
    ownerId: z.string().trim().min(1).max(100),
    reminderOffsetsMinutes: reminderOffsetsSchema,
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: "至少提供一个要更新的字段" });

export const listWorkItemsQuerySchema = z.object({
  objectiveId: emptyToUndefined(z.coerce.number().int().positive().optional()),
  status: emptyToUndefined(statusSchema.optional()),
  q: emptyToUndefined(z.string().trim().min(1).max(100).optional()),
});

export const reorderWorkItemsSchema = z.object({
  objectiveId: idSchema.nullable(),
  parentId: idSchema.nullable(),
  orderedIds: z
    .array(idSchema)
    .min(1, "重排列表不能为空")
    .max(500, "单次最多重排 500 个任务")
    .refine((ids) => new Set(ids).size === ids.length, { message: "重排列表不能包含重复任务" }),
});

export const createWorklogSchema = z.object({
  minutes: z
    .number({ error: "工时必须是数字" })
    .int("工时必须是整数分钟")
    .min(1, "工时至少 1 分钟")
    .max(1440, "单条工时最多 1440 分钟"),
  note: optionalText(1000),
  occurredAt: z.number().int().positive("时间不合法").optional(),
});
