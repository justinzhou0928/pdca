import { z } from "zod";

/** 空字符串归一为 null，避免前端留空时写入空文本。 */
const optionalText = (max: number) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? null : value),
    z.string().trim().max(max, `最多 ${max} 个字符`).nullable().optional(),
  );

const titleSchema = z
  .string({ required_error: "标题不能为空" })
  .trim()
  .min(1, "标题不能为空")
  .max(200, "标题最多 200 个字符");

const logContentSchema = z
  .string({ required_error: "执行记录不能为空" })
  .trim()
  .min(1, "执行记录不能为空")
  .max(2000, "执行记录最多 2000 个字符");

const logMinutesSchema = z
  .number({ invalid_type_error: "花费分钟数必须是数字" })
  .int("花费分钟数必须是整数")
  .min(0, "花费分钟数不能为负")
  .max(1440, "花费分钟数不能超过 1440")
  .nullable()
  .optional();

// 执行时间可选：补记过去做的事；省略记当前时间，拒绝未来时间。
const logCreatedAtSchema = z
  .number({ invalid_type_error: "执行时间必须是 Unix 毫秒时间戳" })
  .int("执行时间必须是整数时间戳")
  .positive("执行时间不合法")
  .refine((value) => value <= Date.now(), "执行时间不能晚于当前时间")
  .optional();

const itemStatusSchema = z.enum(["plan", "doing", "done"]);
const prioritySchema = z.union([z.literal(1), z.literal(2), z.literal(3)], {
  errorMap: () => ({ message: "优先级取值 1-3" }),
});

const dueAtSchema = z
  .number({ invalid_type_error: "截止时间必须是 Unix 毫秒时间戳" })
  .int("截止时间必须是整数时间戳")
  .nullable();

const tagsSchema = z
  .array(z.string().trim().min(1, "标签不能为空").max(32, "标签最多 32 个字符"))
  .max(20, "标签最多 20 个");

export const createItemSchema = z.object({
  title: titleSchema,
  goal: optionalText(2000),
  priority: prioritySchema.optional(),
  dueAt: dueAtSchema.optional(),
  tags: tagsSchema.optional(),
});

export const updateItemSchema = z
  .object({
    title: titleSchema,
    goal: optionalText(2000),
    priority: prioritySchema,
    dueAt: dueAtSchema,
    tags: tagsSchema,
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: "至少需要提供一个要更新的字段",
  });

export const createLogSchema = z.object({
  content: logContentSchema,
  minutes: logMinutesSchema,
  createdAt: logCreatedAtSchema,
});

export const updateLogSchema = z
  .object({
    content: logContentSchema,
    minutes: logMinutesSchema,
    createdAt: logCreatedAtSchema,
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: "至少需要提供一个要更新的字段",
  });

/** 查询串里的空值视为未传，避免 `?status=&tag=` 直接触发校验错误 */
const emptyToUndefined = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((value) => (value === "" ? undefined : value), schema);

const carryOverTaskSchema = z.object({
  title: titleSchema,
  goal: optionalText(2000),
  priority: prioritySchema.optional(),
});

const reviewCoreFields = {
  gap: optionalText(2000),
  reason: optionalText(2000),
  nextAction: optionalText(2000),
};

export const createReviewSchema = z
  .discriminatedUnion("achieved", [
    z.object({
      achieved: z.literal(true),
      evidence: z
        .string({ required_error: "达成时必须填写实际结果" })
        .trim()
        .min(1, "达成时必须填写实际结果")
        .max(2000, "实际结果最多 2000 个字符"),
      ...reviewCoreFields,
    }),
    z.object({
      achieved: z.literal(false),
      ...reviewCoreFields,
      outcome: z.enum(["carryOver", "continue", "abandon"], {
        errorMap: () => ({ message: "未达成时必须选择去向" }),
      }),
      dueAt: z.number().int().positive().optional(),
      tasks: z.array(carryOverTaskSchema).min(1).max(5).optional(),
    }),
  ])
  .superRefine((value, ctx) => {
    if (value.achieved) return;

    if (value.outcome === "abandon") {
      if (value.dueAt !== undefined || value.tasks !== undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "放弃并归档不需要截止时间或事项",
          path: ["outcome"],
        });
      }
      return;
    }

    if (value.dueAt === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "请选择下一轮截止时间",
        path: ["dueAt"],
      });
    } else if (value.dueAt <= Date.now()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "截止时间必须晚于当前时间",
        path: ["dueAt"],
      });
    }

    if (value.outcome === "carryOver" && (!value.tasks || value.tasks.length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "至少保留一条下一轮事项",
        path: ["tasks"],
      });
    }

    if (value.outcome === "continue" && value.tasks !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "继续当前事项不需要拆分事项",
        path: ["tasks"],
      });
    }
  });

export const listItemsQuerySchema = z
  .object({
    status: emptyToUndefined(itemStatusSchema.optional()),
    tag: emptyToUndefined(z.string().trim().min(1).max(32).optional()),
    due: emptyToUndefined(z.literal("today").optional()),
    includeArchived: emptyToUndefined(z.enum(["true", "false"]).optional()),
    archived: emptyToUndefined(z.enum(["exclude", "include", "only"]).optional()),
    q: emptyToUndefined(z.string().trim().min(1).max(100).optional()),
    priority: emptyToUndefined(z.coerce.number().int().min(1).max(3).optional()),
    sort: emptyToUndefined(z.enum(["updated", "due", "priority"]).optional()),
    from: emptyToUndefined(z.coerce.number().int().optional()),
    to: emptyToUndefined(z.coerce.number().int().optional()),
    limit: emptyToUndefined(z.coerce.number().int().min(1).max(200).optional()),
    cursor: emptyToUndefined(z.string().trim().min(1).max(200).optional()),
  })
  .superRefine((value, ctx) => {
    if (value.from !== undefined && value.to !== undefined && value.from > value.to) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "时间范围起点不能晚于终点",
        path: ["from"],
      });
    }
  });

export const listActionsQuerySchema = z.object({
  filter: emptyToUndefined(z.enum(["open", "converted", "all"]).optional()),
  limit: emptyToUndefined(z.coerce.number().int().min(1).max(200).optional()),
  cursor: emptyToUndefined(z.string().trim().min(1).max(200).optional()),
});

export const weeklyQuerySchema = z.object({
  week: emptyToUndefined(
    z
      .string()
      .regex(/^\d{4}-W\d{2}$/, "week 格式应为 YYYY-Www")
      .optional(),
  ),
});

export const createProjectSchema = z.object({
  name: z.string().trim().min(1, "项目名称不能为空").max(100, "项目名称最多 100 个字符"),
});

export const updateProjectSchema = z.object({
  name: z.string().trim().min(1, "项目名称不能为空").max(100, "项目名称最多 100 个字符").optional(),
  visibility: z.enum(["private", "shared"]).optional(),
});

export const inviteProjectMemberSchema = z.object({
  email: z.string().trim().email("邮箱格式不正确").max(254),
  role: z.enum(["editor", "viewer"]).default("viewer"),
});

export const transferProjectOwnerSchema = z.object({
  email: z.string().trim().email("邮箱格式不正确").max(254),
});

export type CreateLogBody = z.infer<typeof createLogSchema>;
export type UpdateLogBody = z.infer<typeof updateLogSchema>;
export type ListItemsQuery = z.infer<typeof listItemsQuerySchema>;
