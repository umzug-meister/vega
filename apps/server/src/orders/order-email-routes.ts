import type { NextFunction, Request, Response, Router } from "express";
import type {
  AdminOrderFamilyMember,
  CreateOrderInput,
  EmailDraft,
  OrderEmailKind,
} from "@vega/domain";
import type { Prisma } from "../generated/prisma/client.js";
import type { AppConfig } from "../config.js";
import { prisma } from "../prisma.js";
import { createConfiguredMailService } from "../mail/configured-mail-service.js";
import {
  declineEmail,
  offerEmail,
  type EmailDraftContent,
} from "../mail/staff-email-templates.js";
import {
  invalidEmail,
  mailNotConfigured,
  respondWithSendResult,
  respondWithStaffEmailStatus,
  sendStaffEmail,
  validateStaffEmailInput,
} from "../mail/staff-email-service.js";
import { orderGrossTotal, orderPdfFilename } from "../pdf/order-pdf.js";
import { orderDataWithRelations, orderRelations } from "./order-relations.js";
import { renderOrderPdf } from "./order-pdf-service.js";
import { loadSignature } from "../staff/signature-name.js";
import { InboxError } from "../inbox/inbox-client.js";
import { createReplyInbox, loadReplyContext } from "../inbox/reply-context.js";
import { getAppSettings } from "../settings/settings-service.js";

type OrderWithRelations = Prisma.OrderGetPayload<{
  include: typeof orderRelations;
}>;

interface EmailContext {
  kind: OrderEmailKind;
  order: OrderWithRelations;
  partner?: OrderWithRelations;
  /** Family member whose linked inbox mail is answered; defaults to `order`. */
  replyOrder: Pick<OrderWithRelations, "id" | "sourceMailUid">;
  draft: EmailDraftContent;
}

type ContextResult =
  | { ok: true; value: EmailContext }
  | { ok: false; status: number; code: string; message: string };

const ORDER_EMAIL_KINDS: readonly OrderEmailKind[] = [
  "offer",
  "offer-pair",
  "decline",
  "message",
];

/**
 * Staff mail routes for one order. "offer-pair" combines the order with
 * exactly one other non-archived member of the same copy family; the server
 * rebuilds the family on every request.
 */
export function registerOrderEmailRoutes(
  router: Router,
  config: Pick<AppConfig, "mail">,
): void {
  router.get("/:orderNumber/family", async (req, res, next) => {
    try {
      const orderNumber = parseOrderNumber(req.params.orderNumber);
      if (orderNumber === null) return notFound(res);
      const order = await prisma.order.findUnique({
        where: { orderNumber },
        select: { id: true, originOrderId: true },
      });
      if (!order) return notFound(res);
      const rootId = order.originOrderId ?? order.id;
      const members = await prisma.order.findMany({
        where: { OR: [{ id: rootId }, { originOrderId: rootId }] },
        orderBy: { orderNumber: "asc" },
        include: orderRelations,
      });
      const sentAt = await loadOfferSentAt(members.map(({ id }) => id));
      const items: AdminOrderFamilyMember[] = members.map((member) => {
        const orderData = orderDataWithRelations(member) as CreateOrderInput;
        const data = asRecord(orderData);
        const basis = asRecord(asRecord(data?.details)?.basis);
        return {
          orderNumber: member.orderNumber,
          isOrigin: member.id === rootId,
          archived: member.archivedAt !== null,
          movingDate:
            typeof data?.movingDate === "string" ? data.movingDate : "",
          workers: numberValue(basis?.workers),
          trucks: numberValue(basis?.trucks),
          grossTotal: orderGrossTotal(orderData),
          offerSentAt: sentAt.get(member.id)?.toISOString() ?? null,
        };
      });
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: { items } });
    } catch (error) {
      next(error);
    }
  });

  router.get("/:orderNumber/email-draft", async (req, res, next) => {
    try {
      const context = await resolveContext(
        req.params.orderNumber,
        req.query.kind,
        req.query.partner,
        req.query.reply === "1",
        req.query.replyOrder,
      );
      if (!context.ok) return fail(res, context);
      const { order, partner, replyOrder, draft } = context.value;
      const attachmentNames =
        context.value.kind === "decline" || context.value.kind === "message"
          ? []
          : [order, ...(partner ? [partner] : [])].map((entry) =>
              orderPdfFilename({
                orderNumber: entry.orderNumber,
                pdfFilename: entry.pdfFilename,
                data: orderDataWithRelations(entry),
              }),
            );
      const body: EmailDraft = {
        to: order.customerEmail ?? "",
        subject: draft.subject,
        contentHtml: draft.contentHtml,
        attachmentNames,
      };
      if (req.query.reply === "1") {
        const orderRow = await prisma.order.findUnique({
          where: { id: replyOrder.id },
          select: { sourceMessageId: true },
        });
        const inbox = createReplyInbox(config);
        if (!orderRow?.sourceMessageId)
          return fail(res, {
            status: 409,
            code: "NO_SOURCE_MAIL",
            message: "Zu diesem Auftrag gibt es keine Ursprungs-E-Mail.",
          });
        if (!inbox) return mailNotConfigured(res);
        const reply = await loadReplyContext(inbox, orderRow.sourceMessageId);
        body.to = reply.to;
        body.subject = reply.subject;
        body.contentHtml = `${draft.contentHtml}<p></p>${reply.quoteHtml}`;
        body.replyToSourceMail = true;
      }
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: body });
    } catch (error) {
      next(error);
    }
  });

  router.post("/:orderNumber/emails/status", async (req, res, next) => {
    try {
      const orderNumber = parseOrderNumber(req.params.orderNumber);
      if (orderNumber === null) return notFound(res);
      const order = await prisma.order.findUnique({
        where: { orderNumber },
        select: { id: true },
      });
      if (!order) return notFound(res);
      await respondWithStaffEmailStatus(
        req as Request,
        res,
        `order:${order.id}`,
        { orderId: order.id },
      );
    } catch (error) {
      next(error);
    }
  });

  router.post("/:orderNumber/emails", async (req, res, next) => {
    try {
      const body = asRecord(req.body) ?? {};
      const partnerParam =
        typeof body.partnerOrderNumber === "number"
          ? String(body.partnerOrderNumber)
          : undefined;
      const context = await resolveContext(
        req.params.orderNumber,
        body.kind,
        partnerParam,
        body.replyToSourceMail === true,
        typeof body.replyOrderNumber === "number"
          ? String(body.replyOrderNumber)
          : undefined,
      );
      if (!context.ok) return fail(res, context);
      const input = validateStaffEmailInput(body);
      if (!input.ok) return invalidEmail(res, input.issues);
      const mailService = createConfiguredMailService(config);
      if (!mailService) return mailNotConfigured(res);
      const { kind, order, partner, replyOrder } = context.value;
      const simpleSignature = body.simpleSignature === true;
      if (
        simpleSignature &&
        ((kind !== "offer" && kind !== "offer-pair") ||
          !replyOrder.sourceMailUid)
      ) {
        return fail(res, {
          status: 400,
          code: "INVALID_SIGNATURE_MODE",
          message: "Die einfache Signatur ist nur für Angebotsantworten aus dem Postfach verfügbar.",
        });
      }
      let replyToMailUid: number | undefined;
      if (body.replyToSourceMail === true) {
        const orderRow = await prisma.order.findUnique({
          where: { id: replyOrder.id },
          select: { sourceMessageId: true },
        });
        const inbox = createReplyInbox(config);
        if (!orderRow?.sourceMessageId || !inbox)
          return fail(res, {
            status: 409,
            code: "NO_SOURCE_MAIL",
            message: "Zu diesem Auftrag gibt es keine Ursprungs-E-Mail.",
          });
        replyToMailUid = (await loadReplyContext(inbox, orderRow.sourceMessageId)).uid;
      }
      const actorName = String(res.locals.staffUser.name);
      const signature = await loadSignature(String(res.locals.staffUser.id));
      const { outboxId, result } = await sendStaffEmail(
        mailService,
        `order:${order.id}`,
        input.value.idempotencyKey,
        async () => {
          const pdfs =
            kind === "decline" || kind === "message"
              ? []
              : await Promise.all(
                  [order, ...(partner ? [partner] : [])].map(renderOrderPdf),
                );
          return {
            orderId: order.id,
            ...(partner ? { optionOrderId: partner.id } : {}),
            kind:
              simpleSignature
                ? "INBOX_OFFER"
                : kind === "decline"
                ? "INQUIRY_DECLINED"
                : kind === "message"
                  ? "ORDER_MESSAGE"
                  : "OFFER",
            to: [input.value.to],
            subject: input.value.subject,
            contentHtml: input.value.contentHtml,
            ...(pdfs.length
              ? {
                  attachments: pdfs.map(({ pdf, filename }) => ({
                    filename,
                    content: pdf.toString("base64"),
                    contentType: "application/pdf",
                  })),
                }
              : {}),
            actorName,
            ...(replyToMailUid ? { replyToMailUid } : {}),
            ...signature,
          };
        },
      );
      respondWithSendResult(req as Request, res, outboxId, result);
    } catch (error) {
      next(error);
    }
  });

  router.use(
    (error: unknown, _req: Request, res: Response, next: NextFunction) => {
      if (error instanceof InboxError) {
        return fail(res, {
          status: error.status,
          code: error.code,
          message: "Die Ursprungs-E-Mail konnte nicht geladen werden.",
        });
      }
      next(error);
    },
  );
}

async function resolveContext(
  orderNumberParam: unknown,
  kindParam: unknown,
  partnerParam: unknown,
  replyToSourceMail = false,
  replyOrderParam?: unknown,
): Promise<ContextResult> {
  const orderNumber = parseOrderNumber(orderNumberParam);
  if (orderNumber === null) return orderNotFound;
  if (
    typeof kindParam !== "string" ||
    !ORDER_EMAIL_KINDS.includes(kindParam as OrderEmailKind)
  ) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_EMAIL_KIND",
      message: "Unbekannte E-Mail-Art.",
    };
  }
  const kind = kindParam as OrderEmailKind;
  const order = await prisma.order.findUnique({
    where: { orderNumber },
    include: orderRelations,
  });
  if (!order) return orderNotFound;
  if (order.archivedAt)
    return {
      ok: false,
      status: 409,
      code: "ORDER_ARCHIVED",
      message:
        "Archivierte Aufträge müssen vor dem Versand wiederhergestellt werden.",
    };
  const data = orderDataWithRelations(order) as CreateOrderInput;
  if (kind === "message")
    return {
      ok: true,
      value: {
        kind,
        order,
        replyOrder: order,
        draft: { subject: "", contentHtml: "" },
      },
    };
  if (kind === "decline")
    return {
      ok: true,
      value: {
        kind,
        order,
        replyOrder: order,
        draft: declineEmail(order.orderNumber, data.customer),
      },
    };
  if (kind === "offer") {
    const settings = await getAppSettings();
    return {
      ok: true,
      value: {
        kind,
        order,
        replyOrder: order,
        draft: offerEmail({
          option: { orderNumber: order.orderNumber, data },
          referenceNumber: order.orderNumber,
          now: new Date(),
          includeMissingDetails: replyToSourceMail,
          hgbUrl: settings.hgbUrl,
        }),
      },
    };
  }
  const rootId = order.originOrderId ?? order.id;
  const partnerNumber = parseOrderNumber(partnerParam);
  const partner =
    partnerNumber === null
      ? null
      : await prisma.order.findUnique({
          where: { orderNumber: partnerNumber },
          include: orderRelations,
        });
  const sameFamily =
    partner !== null &&
    partner.id !== order.id &&
    (partner.id === rootId || partner.originOrderId === rootId);
  if (!partner || !sameFamily || partner.archivedAt) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_OFFER_PARTNER",
      message:
        "Bitte wählen Sie einen anderen, nicht archivierten Auftrag derselben Auftragsfamilie.",
    };
  }
  let replyOrder: EmailContext["replyOrder"] = order;
  if (replyOrderParam !== undefined) {
    const replyOrderNumber = parseOrderNumber(replyOrderParam);
    const candidate =
      replyOrderNumber === null
        ? null
        : await prisma.order.findFirst({
            where: {
              orderNumber: replyOrderNumber,
              OR: [{ id: rootId }, { originOrderId: rootId }],
            },
            select: { id: true, sourceMailUid: true },
          });
    if (!candidate)
      return {
        ok: false,
        status: 400,
        code: "INVALID_REPLY_ORDER",
        message:
          "Der Auftrag mit der Ursprungs-E-Mail gehört nicht zu derselben Auftragsfamilie.",
      };
    replyOrder = candidate;
  }
  const root =
    [order, partner].find(({ id }) => id === rootId) ??
    (await prisma.order.findUniqueOrThrow({
      where: { id: rootId },
      select: { orderNumber: true },
    }));
  const draft = offerEmail({
    option: { orderNumber: order.orderNumber, data },
    secondOption: {
      orderNumber: partner.orderNumber,
      data: orderDataWithRelations(partner) as CreateOrderInput,
    },
    referenceNumber: root.orderNumber,
    now: new Date(),
    includeMissingDetails: replyToSourceMail,
    hgbUrl: (await getAppSettings()).hgbUrl,
  });
  return { ok: true, value: { kind, order, partner, replyOrder, draft } };
}

/** Uses the permanent history because outbox rows are purged after sending. */
async function loadOfferSentAt(
  orderIds: string[],
): Promise<Map<string, Date>> {
  const [direct, asOption] = await Promise.all([
    prisma.emailEvent.groupBy({
      by: ["orderId"],
      where: {
        orderId: { in: orderIds },
        kind: { in: ["OFFER", "INBOX_OFFER"] },
      },
      _max: { sentAt: true },
    }),
    prisma.orderActivityEvent.groupBy({
      by: ["orderId"],
      where: { orderId: { in: orderIds }, action: "OFFER_SENT_AS_OPTION" },
      _max: { createdAt: true },
    }),
  ]);
  const result = new Map<string, Date>();
  for (const [id, date] of [
    ...direct.map((row) => [row.orderId, row._max.sentAt] as const),
    ...asOption.map((row) => [row.orderId, row._max.createdAt] as const),
  ]) {
    if (!id || !date) continue;
    const known = result.get(id);
    if (!known || known < date) result.set(id, date);
  }
  return result;
}

const orderNotFound = {
  ok: false,
  status: 404,
  code: "ORDER_NOT_FOUND",
  message: "Auftrag nicht gefunden.",
} as const;

function fail(
  res: Response,
  error: { status: number; code: string; message: string },
) {
  res
    .status(error.status)
    .json({ error: { code: error.code, message: error.message } });
}
function notFound(res: Response) {
  fail(res, orderNotFound);
}
function parseOrderNumber(value: unknown): number | null {
  return typeof value === "string" &&
    /^\d+$/u.test(value) &&
    Number(value) > 0 &&
    Number(value) <= 2_147_483_647
    ? Number(value)
    : null;
}
function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}
function numberValue(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
