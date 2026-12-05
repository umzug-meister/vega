import { randomUUID } from "node:crypto";
import { Prisma } from "../generated/prisma/client.js";
import { prisma } from "../prisma.js";
import {
  HOSTINGER_MAIL_TIMEOUT_MS,
  MailDeliveryError,
  type MailAttachment,
} from "./hostinger-mail-client.js";
import type { EmailKind, MailService } from "./mail-service.js";
import type { SignatureColor } from "../staff/signature-name.js";

export interface QueueMailInput {
  orderId?: string;
  /** Partner order of a two-option offer; gets a journal entry once the mail is SENT. */
  optionOrderId?: string;
  /** Payment reminder whose `sentAt` is set once this mail is SENT. */
  reminderEventId?: string;
  kind: Exclude<EmailKind, "PASSWORD_RESET">;
  to: string[];
  cc?: string[];
  subject: string;
  contentHtml: string;
  attachments?: MailAttachment[];
  /** INBOX uid of the mail this one replies to (threading + \Answered). */
  replyToMailUid?: number;
  actorName?: string;
  signatureName?: string | null;
  signatureColor?: SignatureColor;
  idempotencyKey: string;
}

/** Stores mail before delivery. It deliberately contains no password-reset token. */
export async function queueMail(input: QueueMailInput): Promise<string> {
  const create = {
    id: randomUUID(),
    ...(input.orderId ? { orderId: input.orderId } : {}),
    ...(input.optionOrderId ? { optionOrderId: input.optionOrderId } : {}),
    ...(input.reminderEventId
      ? { reminderEventId: input.reminderEventId }
      : {}),
    kind: input.kind,
    recipients: (input.cc?.length
      ? { to: input.to, cc: input.cc }
      : input.to) as Prisma.InputJsonValue,
    subject: input.subject,
    contentHtml: input.contentHtml,
    ...(input.replyToMailUid ? { replyToMailUid: input.replyToMailUid } : {}),
    ...(input.attachments
      ? { attachments: input.attachments as unknown as Prisma.InputJsonValue }
      : {}),
    ...(input.actorName ? { actorName: input.actorName } : {}),
    ...(input.signatureName ? { signatureName: input.signatureName } : {}),
    ...(input.signatureColor ? { signatureColor: input.signatureColor } : {}),
    idempotencyKey: input.idempotencyKey,
    nextAttemptAt: new Date(),
  };
  try {
    const row = await prisma.emailOutbox.upsert({
      where: { idempotencyKey: input.idempotencyKey },
      create,
      update: {},
      select: { id: true },
    });
    return row.id;
  } catch (error) {
    // Two concurrent requests with the same key: the loser reuses the winner's row.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      const existing = await prisma.emailOutbox.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
        select: { id: true },
      });
      if (existing) return existing.id;
    }
    throw error;
  }
}

// Leave room for preflight, provider timeout and the short final DB transaction.
export const MAIL_SENDING_STALE_MS = HOSTINGER_MAIL_TIMEOUT_MS + 60_000;

/** Delivered rows keep their content only for operational status checks. */
export const MAIL_OUTBOX_CONTENT_RETENTION_MS = 24 * 60 * 60 * 1000;
/** Rejected rows stay visible for operator diagnosis, then disappear. */
export const MAIL_OUTBOX_REJECTED_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
export const MAIL_OUTBOX_PURGE_BATCH_SIZE = 250;

export async function recoverStaleMailClaims(
  now = new Date(),
  id?: string,
): Promise<number> {
  const result = await prisma.emailOutbox.updateMany({
    where: {
      ...(id ? { id } : {}),
      status: "SENDING",
      OR: [
        { lockedAt: { lte: new Date(now.getTime() - MAIL_SENDING_STALE_MS) } },
        { lockedAt: null },
      ],
    },
    data: { status: "UNKNOWN", lastErrorCode: "MAIL_STALE_SENDING" },
  });
  return result.count;
}

export async function deliverOutboxMail(
  id: string,
  mailService: MailService,
): Promise<"sent" | "not-claimed"> {
  await recoverStaleMailClaims(new Date(), id);
  const lockedAt = new Date();
  const claimed = await prisma.emailOutbox.updateMany({
    where: {
      id,
      status: { in: ["PENDING", "FAILED"] },
      nextAttemptAt: { lte: new Date() },
    },
    data: {
      status: "SENDING",
      lockedAt,
      attempts: { increment: 1 },
      lastErrorCode: null,
    },
  });
  if (claimed.count !== 1) return "not-claimed";

  let sendStarted = false;
  try {
    const row = await prisma.emailOutbox.findUniqueOrThrow({ where: { id } });
    const signatureColor: SignatureColor =
      row.signatureColor === "#28527A"
        ? "#28527A"
        : row.signatureColor === "#CB722F"
          ? "#CB722F"
          : "#000000";
    const recipients = parseRecipients(row.recipients);
    const mailInput = {
      kind: row.kind as EmailKind,
      to: recipients.to,
      ...(recipients.cc.length ? { cc: recipients.cc } : {}),
      subject: row.subject,
      contentHtml: row.contentHtml,
      signatureName: row.signatureName,
      signatureColor,
    };
    const attachments = row.attachments
      ? parseAttachments(row.attachments)
      : undefined;
    sendStarted = true;
    await mailService.send({
      ...mailInput,
      signatureColor,
      ...(row.replyToMailUid ? { replyToMailUid: row.replyToMailUid } : {}),
      ...(attachments ? { attachments } : {}),
    });
    try {
      await prisma.$transaction(async (tx) => {
        await recordMailSent(tx, row, new Date(), {
          status: { in: ["SENDING", "UNKNOWN"] },
          lockedAt,
          attempts: row.attempts,
        });
      });
    } catch {
      // The transaction may itself have committed before its response was lost.
      // Neither case permits another provider send.
      const unknown = new MailDeliveryError(
        "MAIL_SENT_COMMIT_UNCERTAIN",
        false,
        undefined,
        "UNKNOWN",
      );
      try {
        const stored = await prisma.emailOutbox.findUnique({
          where: { id },
          select: { status: true },
        });
        if (stored?.status === "SENT") return "sent";
      } catch {
        throw unknown;
      }
      throw unknown;
    }
    return "sent";
  } catch (error) {
    const deliveryError =
      error instanceof MailDeliveryError
        ? error
        : new MailDeliveryError(
            sendStarted ? "MAIL_SEND_UNCERTAIN" : "MAIL_PREPARATION_FAILED",
            !sendStarted,
            undefined,
            sendStarted ? "UNKNOWN" : "NOT_SENT",
          );
    try {
      const row = await prisma.emailOutbox.findUnique({
        where: { id },
        select: { attempts: true },
      });
      const rejected =
        deliveryError.outcome === "NOT_SENT" && !deliveryError.retryable;
      await prisma.emailOutbox.updateMany({
        where: { id, lockedAt, status: { in: ["SENDING", "UNKNOWN"] } },
        data: {
          status:
            deliveryError.outcome === "UNKNOWN"
              ? "UNKNOWN"
              : deliveryError.retryable
                ? "FAILED"
                : "REJECTED",
          ...(deliveryError.outcome === "UNKNOWN" ? {} : { lockedAt: null }),
          lastErrorCode: deliveryError.code,
          nextAttemptAt: nextRetryAt(row?.attempts ?? 1),
          // A rejected mail is never retried; only its identification metadata
          // stays available in the admin status view.
          ...(rejected
            ? { contentHtml: "", attachments: Prisma.DbNull }
            : {}),
        },
      });
    } catch {
      // The claim remains non-retryable SENDING until stale-claim recovery.
      throw new MailDeliveryError(
        "MAIL_OUTBOX_STATE_UNAVAILABLE",
        false,
        undefined,
        "UNKNOWN",
      );
    }
    throw deliveryError;
  }
}

/** Called by the authenticated internal daily maintenance task; never expose as a public route. */
export interface MailMaintenanceResult {
  sent: number;
  failed: number;
  unknown: number;
}

export interface MailMaintenanceProgress {
  processed: number;
  total: number;
  sent: number;
  failed: number;
}

export type MailProgressReporter = (progress: MailMaintenanceProgress) => void;

export async function deliverDueOutboxMail(
  mailService: MailService,
  limit = 25,
  onProgress?: MailProgressReporter,
): Promise<MailMaintenanceResult> {
  await recoverStaleMailClaims();
  const due = await prisma.emailOutbox.findMany({
    where: {
      status: { in: ["PENDING", "FAILED"] },
      nextAttemptAt: { lte: new Date() },
    },
    orderBy: { nextAttemptAt: "asc" },
    take: limit,
    select: { id: true },
  });
  let sent = 0;
  let failed = 0;
  let processed = 0;
  for (const { id } of due) {
    try {
      if ((await deliverOutboxMail(id, mailService)) === "sent") sent += 1;
    } catch (error) {
      if (!(error instanceof MailDeliveryError)) throw error;
      failed += 1;
    }
    processed += 1;
    onProgress?.({ processed, total: due.length, sent, failed });
  }
  const unknown = await prisma.emailOutbox.count({
    where: { status: "UNKNOWN" },
  });
  return { sent, failed, unknown };
}

async function purgeInBatches(
  batchSize: number,
  loadIds: () => Promise<Array<{ id: string }>>,
  deleteIds: (ids: string[]) => Promise<{ count: number }>,
): Promise<number> {
  let total = 0;
  for (;;) {
    const rows = await loadIds();
    if (rows.length === 0) break;
    const deleted = await deleteIds(rows.map((row) => row.id));
    total += deleted.count;
    // A row changed state between selection and deletion: stop instead of
    // repeatedly selecting the same non-deletable rows.
    if (rows.length < batchSize || deleted.count === 0) break;
  }
  return total;
}

/**
 * Removes terminal outbox rows once their operational purpose has ended.
 * EmailEvent history is intentionally decoupled from this lifecycle.
 * PENDING, FAILED, SENDING and UNKNOWN must never be deleted automatically;
 * REJECTED stays for 30 days so the admin status view can identify the mail.
 */
export async function purgeTerminalOutboxMail(
  now = new Date(),
  batchSize = MAIL_OUTBOX_PURGE_BATCH_SIZE,
): Promise<number> {
  const size = Math.max(1, Math.floor(batchSize));
  const sentCutoff = new Date(now.getTime() - MAIL_OUTBOX_CONTENT_RETENTION_MS);
  const rejectedCutoff = new Date(
    now.getTime() - MAIL_OUTBOX_REJECTED_RETENTION_MS,
  );

  const sent = await purgeInBatches(
    size,
    () =>
      prisma.emailOutbox.findMany({
        where: { status: "SENT", sentAt: { lte: sentCutoff } },
        select: { id: true },
        orderBy: { sentAt: "asc" },
        take: size,
      }),
    (ids) =>
      prisma.emailOutbox.deleteMany({
        where: { id: { in: ids }, status: "SENT", sentAt: { lte: sentCutoff } },
      }),
  );

  const abandoned = await purgeInBatches(
    size,
    () =>
      prisma.emailOutbox.findMany({
        where: {
          status: { in: ["NOT_QUEUED", "RESOLVED"] },
          updatedAt: { lte: sentCutoff },
        },
        select: { id: true },
        orderBy: { updatedAt: "asc" },
        take: size,
      }),
    (ids) =>
      prisma.emailOutbox.deleteMany({
        where: {
          id: { in: ids },
          status: { in: ["NOT_QUEUED", "RESOLVED"] },
          updatedAt: { lte: sentCutoff },
        },
      }),
  );

  const rejected = await purgeInBatches(
    size,
    () =>
      prisma.emailOutbox.findMany({
        where: { status: "REJECTED", updatedAt: { lte: rejectedCutoff } },
        select: { id: true },
        orderBy: { updatedAt: "asc" },
        take: size,
      }),
    (ids) =>
      prisma.emailOutbox.deleteMany({
        where: {
          id: { in: ids },
          status: "REJECTED",
          updatedAt: { lte: rejectedCutoff },
        },
      }),
  );

  // History without an order is not shown anywhere and only keeps metadata.
  const orphanEvents = await purgeInBatches(
    size,
    () =>
      prisma.emailEvent.findMany({
        where: {
          outboxId: null,
          orderId: null,
          sentAt: { lte: sentCutoff },
        },
        select: { id: true },
        orderBy: { sentAt: "asc" },
        take: size,
      }),
    (ids) =>
      prisma.emailEvent.deleteMany({
        where: {
          id: { in: ids },
          outboxId: null,
          orderId: null,
          sentAt: { lte: sentCutoff },
        },
      }),
  );

  return sent + abandoned + rejected + orphanEvents;
}

function parseRecipients(value: Prisma.JsonValue): { to: string[]; cc: string[] } {
  if (Array.isArray(value) && value.every((entry) => typeof entry === "string")) {
    return { to: value as string[], cc: [] };
  }
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    const recipients = value as Prisma.JsonObject;
    const to = recipients.to;
    const cc = recipients.cc;
    if (
      Array.isArray(to) && to.every((entry) => typeof entry === "string") &&
      (cc === undefined || (Array.isArray(cc) && cc.every((entry) => typeof entry === "string")))
    ) {
      return { to: to as string[], cc: (cc ?? []) as string[] };
    }
  }
  throw new MailDeliveryError("INVALID_OUTBOX_RECIPIENTS", false);
}

function parseAttachments(
  value: Exclude<Prisma.JsonValue, null>,
): MailAttachment[] {
  if (!Array.isArray(value))
    throw new MailDeliveryError("INVALID_OUTBOX_ATTACHMENTS", false);
  return value as unknown as MailAttachment[];
}

function nextRetryAt(attempt: number): Date {
  const delayMs = Math.min(
    60_000 * 2 ** Math.min(attempt - 1, 8),
    24 * 60 * 60 * 1000,
  );
  return new Date(Date.now() + delayMs);
}

type SentMail = {
  id: string;
  orderId: string | null;
  kind: string;
  actorName: string | null;
  reminderEventId: string | null;
  optionOrderId: string | null;
};

export async function recordMailSent(
  tx: Prisma.TransactionClient,
  row: SentMail,
  sentAt: Date,
  guard: Prisma.EmailOutboxWhereInput,
  lastErrorCode: string | null = null,
): Promise<void> {
  const updated = await tx.emailOutbox.updateMany({
    where: { id: row.id, ...guard },
    data: {
      status: "SENT",
      sentAt,
      lockedAt: null,
      lastErrorCode,
      attachments: Prisma.DbNull,
    },
  });
  if (updated.count !== 1)
    throw new MailDeliveryError(
      "MAIL_CLAIM_CHANGED",
      false,
      undefined,
      "UNKNOWN",
    );
  await tx.emailEvent.create({
    data: {
      id: randomUUID(),
      outboxId: row.id,
      orderId: row.orderId,
      kind: row.kind,
      actorName: row.actorName,
      sentAt,
    },
  });
  if (
    row.orderId &&
    (row.kind === "OFFER" || row.kind === "INBOX_OFFER" || row.kind === "INQUIRY_DECLINED")
  ) {
    await tx.order.updateMany({
      where: { id: row.orderId },
      data: { edited: true },
    });
  }
  if (row.reminderEventId)
    await tx.reminderEvent.updateMany({
      where: { id: row.reminderEventId },
      data: { sentAt },
    });
  if (row.optionOrderId) {
    await tx.orderActivityEvent.create({
      data: {
        id: randomUUID(),
        orderId: row.optionOrderId,
        action: "OFFER_SENT_AS_OPTION",
        actorName: row.actorName ?? "-",
        createdAt: sentAt,
      },
    });
  }
}
