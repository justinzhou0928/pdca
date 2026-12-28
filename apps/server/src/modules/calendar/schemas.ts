import { z } from "zod";

const weekdaySchema = z.enum(["MO", "TU", "WE", "TH", "FR", "SA", "SU"]);

export function isValidIanaTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format();
    return true;
  } catch {
    return false;
  }
}

export const recurrenceInputSchema = z
  .object({
    freq: z.enum(["DAILY", "WEEKLY", "MONTHLY", "YEARLY"]),
    interval: z.number().int().min(1).max(99).optional(),
    weekdays: z.array(weekdaySchema).min(1).max(7).optional(),
    monthDay: z
      .number()
      .int()
      .refine(
        (value) => (value >= 1 && value <= 31) || (value <= -1 && value >= -31),
        "每月日期不合法",
      )
      .optional(),
    count: z.number().int().min(1).max(500).optional(),
    until: z.number().int().positive().optional(),
    timezone: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .refine(isValidIanaTimeZone, "时区必须是有效的 IANA 时区")
      .optional(),
  })
  .superRefine((value, ctx) => {
    if (value.freq === "WEEKLY" && !value.weekdays?.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "每周重复需要至少选择一天",
        path: ["weekdays"],
      });
    }
    if (value.freq === "MONTHLY" && value.monthDay == null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "每月重复需要选择日期",
        path: ["monthDay"],
      });
    }
    if (value.count != null && value.until != null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "结束条件不能同时设置次数和日期",
        path: ["count"],
      });
    }
  });

export const reminderOffsetsSchema = z.array(z.number().int().min(0).max(43_200)).max(10);

export const calendarQuerySchema = z
  .object({
    from: z.coerce.number().int().positive(),
    to: z.coerce.number().int().positive(),
    scope: z.enum(["mine", "all"]).default("mine"),
  })
  .refine((value) => value.to >= value.from, { message: "结束时间不能早于开始时间", path: ["to"] })
  // A year view spans the visible weeks of all 12 months: up to 366 + 12 days.
  .refine((value) => value.to - value.from <= 380 * 86_400_000, {
    message: "日历查询范围不能超过 380 天",
    path: ["to"],
  });

export const reminderSnoozeSchema = z.object({
  minutes: z.number().int().min(1).max(10_080),
});
