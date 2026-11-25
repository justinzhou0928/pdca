-- 纯个人空间：邀请流程不存在，移除遗留的 tenancy.invitation。
-- 策略与索引随表一起删除。
drop table if exists tenancy."invitation";