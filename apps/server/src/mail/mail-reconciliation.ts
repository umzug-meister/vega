import { randomUUID } from "node:crypto";
import type { UncertainMailListDto } from "@vega/domain";
import { Prisma } from "../generated/prisma/client.js";
import { prisma } from "../prisma.js";
import { recordMailSent, recoverStaleMailClaims } from "./mail-outbox-service.js";

export interface MailReconciliation {
  outboxId: string;
  actorName: string;
  evidenceRef: string;
  workersStopped: true;
  resolution: { status: "SENT"; sentFolderUid: number; sentAt: Date } | { status: "NOT_SENT"; providerConfirmedNotSent: true };
}

/**
 * Operator-only recovery, never an automatic inference from a missing Sent copy.
 * SENT means provider submission, not receipt by the customer. The operator must
 * verify the original INBOX.Sent message or obtain provider confirmation.
 */
export async function reconcileOutboxMail(input: MailReconciliation): Promise<{ status: "SENT" | "PENDING"; auditId: string }> {
  if (input.workersStopped !== true || !input.actorName.trim() || input.actorName.length > 191 ||
      !/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,99}$/u.test(input.evidenceRef)) {
    throw new Error("INVALID_MAIL_RECONCILIATION");
  }
  if (input.resolution.status === "SENT") {
    if (!Number.isSafeInteger(input.resolution.sentFolderUid) || input.resolution.sentFolderUid < 1 ||
        !Number.isFinite(input.resolution.sentAt.getTime()) || input.resolution.sentAt > new Date()) {
      throw new Error("INVALID_MAIL_RECONCILIATION");
    }
  } else if (input.resolution.providerConfirmedNotSent !== true) {
    throw new Error("MAIL_NOT_SENT_CONFIRMATION_REQUIRED");
  }
  await recoverStaleMailClaims(new Date(), input.outboxId);
  return prisma.$transaction(async (tx) => {
    const row = await tx.emailOutbox.findUniqueOrThrow({ where: { id: input.outboxId } });
    if (row.status !== "UNKNOWN") throw new Error("MAIL_RECONCILIATION_REQUIRES_UNKNOWN");
    const guard = { status: "UNKNOWN", attempts: row.attempts, lockedAt: row.lockedAt };
    const status = input.resolution.status === "SENT" ? "SENT" : "PENDING";
    if (input.resolution.status === "SENT") {
      await recordMailSent(tx, row, input.resolution.sentAt, guard, "MAIL_RECONCILED_SENT");
    } else {
      const updated = await tx.emailOutbox.updateMany({
        where: { id: row.id, ...guard },
        data: { status: "PENDING", lockedAt: null, nextAttemptAt: new Date(), lastErrorCode: "MAIL_RECONCILED_NOT_SENT" },
      });
      if (updated.count !== 1) throw new Error("MAIL_RECONCILIATION_CONFLICT");
    }
    // A terminal, non-deliverable outbox record preserves recovery evidence
    // without inventing a successful EmailEvent for a NOT_SENT decision.
    const auditId = randomUUID();
    await tx.emailOutbox.create({
      data: {
        id: auditId,
        orderId: row.orderId,
        kind: "MAIL_RECONCILIATION",
        status: "RESOLVED",
        recipients: [],
        subject: "MAIL_RECONCILIATION",
        contentHtml: JSON.stringify({
          outboxId: row.id, attempt: row.attempts, resolution: input.resolution.status,
          evidenceRef: input.evidenceRef,
          ...(input.resolution.status === "SENT" ? { folder: "INBOX.Sent", uid: input.resolution.sentFolderUid, sentAt: input.resolution.sentAt.toISOString() } : {}),
        }),
        actorName: input.actorName.trim(),
        idempotencyKey: `reconciliation:${auditId}`,
        nextAttemptAt: new Date(),
        attachments: Prisma.DbNull,
      },
    });
    return { status, auditId };
  });
}

/**
 * One-click confirmation used by the admin UI after the operator has checked
 * the message themselves. It never sends anything; it only records the
 * terminal SENT state plus an auditable RESOLVED row with actor and timestamp.
 */
export async function confirmUncertainMailSent(input: {
  outboxId: string;
  actorName: string;
}): Promise<{ status: "SENT"; auditId: string }> {
  const actorName = input.actorName.trim();
  if (!actorName || actorName.length > 191) {
    throw new Error("INVALID_MAIL_RECONCILIATION");
  }
  await recoverStaleMailClaims(new Date(), input.outboxId);
  return prisma.$transaction(async (tx) => {
    const row = await tx.emailOutbox.findUnique({ where: { id: input.outboxId } });
    if (!row) throw new Error("MAIL_RECONCILIATION_NOT_FOUND");
    if (row.status !== "UNKNOWN") throw new Error("MAIL_RECONCILIATION_REQUIRES_UNKNOWN");
    const guard = { status: "UNKNOWN", attempts: row.attempts, lockedAt: row.lockedAt };
    const sentAt = new Date();
    await recordMailSent(tx, row, sentAt, guard, "MAIL_MANUAL_CONFIRMED_SENT");
    const auditId = randomUUID();
    await tx.emailOutbox.create({
      data: {
        id: auditId,
        orderId: row.orderId,
        kind: "MAIL_RECONCILIATION",
        status: "RESOLVED",
        recipients: [],
        subject: "MAIL_RECONCILIATION",
        contentHtml: JSON.stringify({
          outboxId: row.id,
          attempt: row.attempts,
          resolution: "SENT",
          confirmedBy: actorName,
          sentAt: sentAt.toISOString(),
          manual: true,
        }),
        actorName,
        idempotencyKey: `reconciliation:${auditId}`,
        nextAttemptAt: new Date(),
        attachments: Prisma.DbNull,
      },
    });
    return { status: "SENT" as const, auditId };
  });
}

/**
 * Read model for the admin reconciliation tab. Only metadata leaves the
 * server; recipients, subjects and bodies stay in the database for UNKNOWN and
 * SENDING rows. REJECTED rows additionally expose recipient, subject and actor
 * so the failed message can be identified.
 */
function safeRecipients(value: Prisma.JsonValue): { to: string[]; cc: string[] } {
  if (Array.isArray(value) && value.every((entry) => typeof entry === "string")) {
    return { to: value as string[], cc: [] };
  }
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    const recipients = value as Prisma.JsonObject;
    const to = recipients.to;
    const cc = recipients.cc;
    if (
      Array.isArray(to) &&
      to.every((entry) => typeof entry === "string") &&
      (cc === undefined ||
        (Array.isArray(cc) && cc.every((entry) => typeof entry === "string")))
    ) {
      return { to: to as string[], cc: (cc ?? []) as string[] };
    }
  }
  return { to: [], cc: [] };
}

export async function listUncertainMail(limit = 100): Promise<UncertainMailListDto> {
  await recoverStaleMailClaims();
  const take = Math.min(Math.max(Math.floor(limit) || 100, 1), 200);
  const select = {
    id: true,
    kind: true,
    status: true,
    attempts: true,
    lastErrorCode: true,
    lockedAt: true,
    createdAt: true,
    recipients: true,
    subject: true,
    actorName: true,
    order: { select: { orderNumber: true } },
  } as const;
  const [pendingRows, rejectedRows, unknownCount, sendingCount, rejectedCount] = await Promise.all([
    prisma.emailOutbox.findMany({
      where: { status: { in: ["UNKNOWN", "SENDING"] } },
      select,
      orderBy: { createdAt: "asc" },
      take,
    }),
    prisma.emailOutbox.findMany({
      where: { status: "REJECTED" },
      select,
      orderBy: { createdAt: "asc" },
      take,
    }),
    prisma.emailOutbox.count({ where: { status: "UNKNOWN" } }),
    prisma.emailOutbox.count({ where: { status: "SENDING" } }),
    prisma.emailOutbox.count({ where: { status: "REJECTED" } }),
  ]);
  const rows = [...pendingRows, ...rejectedRows];
  return {
    items: rows.map((row) => {
      const rejected = row.status === "REJECTED";
      return {
        id: row.id,
        kind: row.kind,
        status:
          row.status === "SENDING"
            ? "SENDING"
            : rejected
              ? "REJECTED"
              : "UNKNOWN",
        attempts: row.attempts,
        lastErrorCode: row.lastErrorCode,
        lockedAt: row.lockedAt?.toISOString() ?? null,
        createdAt: row.createdAt.toISOString(),
        orderNumber: row.order?.orderNumber ?? null,
        recipients: rejected ? safeRecipients(row.recipients) : null,
        subject: rejected ? row.subject : null,
        actorName: rejected ? row.actorName : null,
      };
    }),
    unknownCount,
    sendingCount,
    rejectedCount,
  };
}

export async function inspectUncertainMail(limit = 25): Promise<Array<{ id: string; status: string; attempts: number; lastErrorCode: string | null; lockedAt: Date | null }>> {
  await recoverStaleMailClaims();
  return prisma.emailOutbox.findMany({
    where: { status: { in: ["UNKNOWN", "SENDING"] } },
    select: { id: true, status: true, attempts: true, lastErrorCode: true, lockedAt: true },
    orderBy: { createdAt: "asc" },
    take: Math.min(Math.max(Math.floor(limit) || 25, 1), 200),
  });
}
