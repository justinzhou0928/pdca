import { z } from "zod";

export const createProjectSchema = z.object({
  name: z.string().trim().min(1, "项目名称不能为空").max(100, "项目名称最多 100 个字符"),
});

export const updateProjectSchema = z.object({
  name: z.string().trim().min(1, "项目名称不能为空").max(100).optional(),
  visibility: z.enum(["private", "shared"]).optional(),
});

export const inviteProjectMemberSchema = z.object({
  email: z.string().trim().email("邮箱格式不正确").max(254),
  role: z.enum(["editor", "viewer"]).default("viewer"),
});

export const acceptInviteSchema = z.object({
  token: z.string().trim().min(20, "邀请令牌不合法").max(200, "邀请令牌不合法"),
});
