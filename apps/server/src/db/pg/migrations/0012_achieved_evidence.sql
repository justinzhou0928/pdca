-- 新写入的达成记录必须在数据库层也有实际结果；
-- 历史达成记录可能没有该字段，用 NOT VALID 只约束新行。
alter table app."reviews" add constraint "reviews_achieved_evidence_check"
  check (not "achieved" or "evidence" is not null) not valid;