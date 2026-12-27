import { z } from "zod";

/** Empty strings become null for optional text columns. */
export const optionalText = (max: number) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? null : value),
    z.string().trim().max(max, `最多 ${max} 个字符`).nullable().optional(),
  );

export const requiredText = (label: string, max: number) =>
  z
    .string({ required_error: `${label}不能为空` })
    .trim()
    .min(1, `${label}不能为空`)
    .max(max, `${label}最多 ${max} 个字符`);

/** Unix milliseconds. Nullable so the field can be explicitly cleared in a PATCH. */
export const timestampSchema = z
  .number({ invalid_type_error: "时间必须是 Unix 毫秒时间戳" })
  .int("时间必须是整数时间戳")
  .positive("时间不合法")
  .nullable();

export const idSchema = z.number({ invalid_type_error: "ID 必须是数字" }).int().positive();

export const emptyToUndefined = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((value) => (value === "" ? undefined : value), schema);

export const pageLimitSchema = z.coerce.number().int().min(1).max(200).optional();
