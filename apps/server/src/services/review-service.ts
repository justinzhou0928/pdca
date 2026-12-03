import { eq } from "drizzle-orm";
import type { SubmitReviewInput, SubmitReviewResult } from "@pdca/shared";
import type { PgDb } from "../db/pg/client.js";
import { actions, items, reviews, type ActionRow, type ReviewRow } from "../db/pg/schema.js";
import { actorOf, loadActors } from "../lib/actors.js";
import { toAction, toItem, toReview } from "../lib/dto.js";
import { badRequest, conflict, notFound } from "../lib/errors.js";

export type { SubmitReviewResult };

function normalizeText(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Check + Act：提交本轮检查。
 * 达成 -> done；未达成 -> 保持 doing，记录本轮实际结果，后续可以继续执行并再次检查。
 * “经验/下一步”有内容时沉淀为改进项，不强制拆下一轮事项。
 */
export async function submitReview(
  db: PgDb,
  projectId: string,
  itemId: number,
  input: SubmitReviewInput,
  now: Date = new Date(),
): Promise<SubmitReviewResult> {
  const evidence = input.evidence.trim();
  const nextAction = normalizeText(input.nextAction);
  if (evidence.length === 0) throw badRequest("VALIDATION_ERROR", "必须填写实际结果");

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

  const reviewRows = await db
    .insert(reviews)
    .values({
      projectId,
      itemId,
      achieved: input.achieved,
      evidence,
      nextAction,
      createdAt: now,
    })
    .returning();
  const review = reviewRows[0] as ReviewRow | undefined;
  if (!review) throw notFound("检查创建失败");

  const updated = (
    await db
      .update(items)
      .set({ status: input.achieved ? "done" : "doing", updatedAt: now })
      .where(eq(items.id, itemId))
      .returning()
  )[0];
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
  };
}
