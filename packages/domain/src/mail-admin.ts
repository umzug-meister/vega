/**
 * Safe metadata for the internal mail-status tab. Mail bodies never leave the
 * server; recipient, subject and actor are included only for terminal
 * REJECTED rows so operators can identify the failed message. UNKNOWN and
 * SENDING rows stay content-free.
 */
export interface UncertainMailDto {
  id: string;
  kind: string;
  status: "UNKNOWN" | "SENDING" | "REJECTED";
  attempts: number;
  lastErrorCode: string | null;
  lockedAt: string | null;
  createdAt: string;
  orderNumber: number | null;
  recipients: { to: string[]; cc: string[] } | null;
  subject: string | null;
  actorName: string | null;
}

export interface UncertainMailListDto {
  items: UncertainMailDto[];
  unknownCount: number;
  sendingCount: number;
  rejectedCount: number;
}

export interface MailReconciliationResultDto {
  status: "SENT" | "PENDING";
  auditId: string;
}
