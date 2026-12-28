import { z } from "zod";

export const transferRequestSchema = z.object({
  userId: z.string().trim().min(1, "请选择目标用户").max(100),
});

export const acceptTransferSchema = z.object({
  token: z.string().trim().min(20, "所有权转移令牌不合法").max(200),
});
