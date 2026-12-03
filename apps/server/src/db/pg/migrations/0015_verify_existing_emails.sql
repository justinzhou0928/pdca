-- 站内账号均由管理员预置，不存在自助注册；统一身份接入前将既有账号视为已验证，
-- 否则 Casdoor 首次登录会因本地 email_verified=false 拒绝按邮箱合并。
update auth."user" set email_verified = true where email_verified = false;--> statement-breakpoint