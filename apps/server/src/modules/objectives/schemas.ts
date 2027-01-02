import { z } from "zod";
import {
  emptyToUndefined,
  optionalText,
  requiredText,
  timestampSchema,
} from "../../infra/validation.js";

const metricSchema = z.object({
  name: requiredText("指标名称", 100),
  unit: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? null : value),
    z.string().trim().max(30).nullable().optional(),
  ),
  direction: z.enum(["lower_is_better", "higher_is_better"]),
  baseline: z.number().finite(),
  target: z.number().finite(),
  current: z.number().finite(),
});

export const createObjectiveSchema = z.object({
  title: requiredText("目标标题", 200),
  description: optionalText(4000),
  successCriteria: requiredText("成功标准", 2000),
  priority: z.enum(["p1", "p2", "p3"]).optional(),
  ownerId: z.string().trim().min(1).max(100).optional(),
  reviewerId: z.string().trim().min(1).max(100).nullable().optional(),
  dueAt: timestampSchema.optional(),
  nextCheckAt: timestampSchema.optional(),
  checkinCadenceDays: z.number().int().min(1).max(365).optional(),
  metric: metricSchema.nullable().optional(),
});

export const updateObjectiveSchema = z
  .object({
    title: requiredText("目标标题", 200),
    description: optionalText(4000),
    successCriteria: requiredText("成功标准", 2000),
    priority: z.enum(["p1", "p2", "p3"]).optional(),
    ownerId: z.string().trim().min(1).max(100),
    reviewerId: z.string().trim().min(1).max(100).nullable(),
    dueAt: timestampSchema,
    nextCheckAt: timestampSchema,
    checkinCadenceDays: z.number().int().min(1).max(365),
    metric: metricSchema.nullable(),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: "至少提供一个要更新的字段" });

export const listObjectivesQuerySchema = z.object({
  q: emptyToUndefined(z.string().trim().min(1).max(100).optional()),
  status: emptyToUndefined(
    z
      .enum(["active", "closed", "on_track", "caution", "off_track", "achieved", "cancelled"])
      .optional(),
  ),
});

export const createCheckInSchema = z
  .object({
    clientRequestId: z.string().uuid("请求标识无效"),
    status: z.enum(["on_track", "caution", "off_track"]),
    result: requiredText("实际结果", 4000),
    blockers: optionalText(4000),
    nextStep: optionalText(1000),
    decision: z.enum(["continue", "adjust", "complete", "stop"]),
    metricValue: z.number().finite().nullable().optional(),
    retrospective: optionalText(4000),
    createFollowUp: z.boolean().optional(),
    followUpOwnerId: z.string().trim().min(1).max(100).nullable().optional(),
    followUpDueAt: timestampSchema.optional(),
  })
  .superRefine((value, ctx) => {
    if (value.decision === "complete" && !value.retrospective?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "选择完成并复盘时必须填写复盘",
        path: ["retrospective"],
      });
    }
    if (value.createFollowUp && !value.nextStep?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "创建后续任务前需要填写下一步",
        path: ["nextStep"],
      });
    }
  });

export const createCommentSchema = z.object({
  body: requiredText("评论", 4000),
});
