import { z } from "zod";
import { emptyToUndefined } from "../../infra/validation.js";

export const weeklyQuerySchema = z.object({
  week: emptyToUndefined(
    z
      .string()
      .regex(/^\d{4}-W\d{2}$/, "week 格式应为 YYYY-Www")
      .optional(),
  ),
});
