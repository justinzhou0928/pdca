import { eq } from "drizzle-orm";
import type { ReviewOutcome, SubmitReviewInput, SubmitReviewResult } from "@pdca/shared";
import type { PgDb } from "../db/pg/client.js";
import {
  actions,
  items,
  reviews,
  type ActionRow,
  type ItemRow,
  type ReviewRow,
} from "../db/pg/schema.js";
import { actorOf, loadActors } from "../lib/actors.js";
import { toAction, toItem, toReview } from "../lib/dto.js";
import { badRequest, conflict, notFound } from "../lib/errors.js";

export type { SubmitReviewResult };

function normalizeText(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function requireFutureDue(dueAt: number | undefined, now: Date): Date {
  if (dueAt === undefined) {
    throw badRequest("VALIDATION_ERROR", "未达成时必须选择下一轮截止时间");
  }
  const due = new Date(dueAt);
  if (due <= now) {
    throw badRequest("VALIDATION_ERROR", "下一轮截止时间必须晚于当前时间");
  }
  return due;
}

/**
 * Check + Act：提交检查，并按结果完成处置。
 * 达成 -> done；未达成必须在同一次提交里选择去向：
 * - continue：继续当前事项，更新截止时间；
 * - carryOver：拆成 1-5 条下一轮计划，归档原事项；
 * - abandon：归档原事项。
 * 调用方保证在 withProject 事务内执行（整个检查是一个原子操作）。
 */
export async function submitReview(
  db: PgDb,
  projectId: string,
  itemId: number,
  input: SubmitReviewInput,
  now: Date = new Date(),
): Promise<SubmitReviewResult> {
  // 达成时保留实际结果与可选的经验沉淀；偏差/原因只属于未达成。
  const evidence = input.achieved ? input.evidence.trim() : null;
  const gap = input.achieved ? null : normalizeText(input.gap);
  const reason = input.achieved ? null : normalizeText(input.reason);
  const nextAction = normalizeText(input.nextAction);

  const currentRows = await db
    .select()
    .from(items)
    .where(eq(items.id, itemId))
    .limit(1)
    .for("update");
  const current = currentRows[0];

  if (!current) throw notFound("事项不存在");

  if (current.archivedAt !== null) {
    throw conflict("ARCHIVED_ITEM", "已归档事项不能提交检查");
  }

  if (current.status === "plan") {
    throw conflict("INVALID_STATE_TRANSITION", "计划中的事项请先开始执行再检查");
  }

  if (current.status === "done") {
    throw conflict("INVALID_STATE_TRANSITION", "事项已完成，无需再次检查");
  }

  if (!input.achieved && gap === null && reason === null) {
    throw badRequest("REVIEW_REQUIRES_REASON", "未达成时必须填写偏差或原因");
  }

  let outcome: ReviewOutcome | null = null;
  let nextDueAt: Date | null = null;

  if (!input.achieved) {
    outcome = input.outcome;

    if (outcome !== "abandon") {
      nextDueAt = requireFutureDue(input.dueAt, now);
    }

    if (outcome === "carryOver" && (!input.tasks || input.tasks.length === 0)) {
      throw badRequest("VALIDATION_ERROR", "至少保留一条下一轮事项");
    }
  }

  const reviewRows = await db
    .insert(reviews)
    .values({
      projectId,
      itemId,
      achieved: input.achieved,
      evidence,
      gap,
      reason,
      nextAction,
      outcome,
      createdAt: now,
    })
    .returning();
  const review = reviewRows[0] as ReviewRow | undefined;
  if (!review) throw notFound("检查创建失败");

  const carriedRows: ItemRow[] = [];
  let updated: ItemRow | undefined;

  if (input.achieved) {
    updated = (
      await db
        .update(items)
        .set({ status: "done", updatedAt: now })
        .where(eq(items.id, itemId))
        .returning()
    )[0];
  } else if (input.outcome === "continue") {
    updated = (
      await db
        .update(items)
        .set({ status: "doing", dueAt: nextDueAt, updatedAt: now })
        .where(eq(items.id, itemId))
        .returning()
    )[0];
  } else if (input.outcome === "abandon") {
    updated = (
      await db
        .update(items)
        .set({ archivedAt: now, updatedAt: now })
        .where(eq(items.id, itemId))
        .returning()
    )[0];
  } else {
    for (const task of input.tasks ?? []) {
      const created = (
        await db
          .insert(items)
          .values({
            projectId,
            title: task.title,
            goal: task.goal ?? current.goal,
            status: "plan",
            priority: task.priority ?? current.priority,
            dueAt: nextDueAt,
            tags: current.tags,
            createdAt: now,
            updatedAt: now,
            carriedFromItemId: itemId,
          })
          .returning()
      )[0];

      if (created) carriedRows.push(created);
    }

    updated = (
      await db
        .update(items)
        .set({ archivedAt: now, updatedAt: now })
        .where(eq(items.id, itemId))
        .returning()
    )[0];
  }

  if (!updated) throw notFound("事项不存在");

  let action: ActionRow | undefined;
  if (nextAction !== null) {
    action = (
      await db
        .insert(actions)
        .values({
          projectId,
          reviewId: review.id,
          content: nextAction,
          convertedToItemId: null,
          createdAt: now,
        })
        .returning()
    )[0];
  }

  const actors = await loadActors(db, [review.createdBy, action?.createdBy]);

  return {
    review: toReview(review, actorOf(actors, review.createdBy)),
    item: toItem(updated),
    action: action
      ? toAction(action, actorOf(actors, action.createdBy), actorOf(actors, action.updatedBy))
      : null,
    carriedItems: carriedRows.map(toItem),
  };
}
