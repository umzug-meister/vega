import { Router, type RequestHandler } from "express";
import { join } from "node:path";
import type { AppConfig } from "../config.js";
import { createAdminRateLimit } from "../http-rate-limit.js";
import { GEMINI_TIMEOUT_MS } from "../inbox/gemini-client.js";
import {
  confirmUncertainMailSent,
  listUncertainMail,
} from "../mail/mail-reconciliation.js";
import { clientAbortSignal, PROVIDER_TIMEOUT_MS } from "../maps/provider-request.js";
import { runSetupSmokeTest, setupInfo } from "./maintenance-service.js";
import { activateCustomerFormVersion, activeCustomerFormVersion, isUnavailableCustomerFormError, listCustomerFormVersions } from "./customer-form-versions.js";

const OUTBOX_ID = /^[A-Za-z0-9-]{1,191}$/u;

class RequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

function trustedOrigin(config: AppConfig): RequestHandler {
  return (req, res, next) => {
    if (
      req.headers.origin !== undefined &&
      !config.betterAuthTrustedOrigins.includes(req.headers.origin)
    ) {
      res.status(403).json({
        error: { code: "INVALID_ORIGIN", message: "Ungültige Anfrage-Origin." },
      });
      return;
    }
    next();
  };
}

const reconciliationErrors: Record<
  string,
  { status: number; message: string }
> = {
  INVALID_MAIL_RECONCILIATION: {
    status: 400,
    message: "Angaben unvollständig oder ungültig.",
  },
  MAIL_RECONCILIATION_NOT_FOUND: {
    status: 404,
    message: "Die E-Mail wurde nicht gefunden.",
  },
  MAIL_RECONCILIATION_REQUIRES_UNKNOWN: {
    status: 409,
    message: "Nur E-Mails mit Status UNKNOWN können abgeglichen werden.",
  },
  MAIL_RECONCILIATION_CONFLICT: {
    status: 409,
    message: "Der Datensatz wurde inzwischen geändert. Bitte neu laden.",
  },
  MAIL_CLAIM_CHANGED: {
    status: 409,
    message: "Der Datensatz wurde inzwischen geändert. Bitte neu laden.",
  },
};

export function createMaintenanceRouter(config: AppConfig, versionsDirectory: string) {
  const router = Router();
  const info = setupInfo(config);
  router.use((_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  router.get("/", (_req, res) => {
    res.json({ data: info });
  });
  router.get("/customer-forms", async (req, res, next) => {
    try {
      const versions = await listCustomerFormVersions(versionsDirectory, config.appBaseUrl);
      for (const version of versions) {
        if (!version.available) req.log.warn(
          { event: "customer-form-version-unavailable", version: version.version },
          "customer form version unavailable",
        );
      }
      res.json({ data: versions });
    } catch (error) {
      next(error);
    }
  });
  router.post("/customer-forms/:version/activate", trustedOrigin(config), createAdminRateLimit({ max: 30 }), async (req, res, next) => {
    try {
      const version = req.params.version;
      if (typeof version !== "string" || !/^v[1-9]\d*$/u.test(version)) {
        res.status(400).json({ error: { code: "INVALID_CUSTOMER_FORM_VERSION", message: "Ungültige Formularversion." } });
        return;
      }
      try {
        await activateCustomerFormVersion(versionsDirectory, version);
      } catch (error) {
        if (isUnavailableCustomerFormError(error)) {
          res.status(404).json({ error: { code: "CUSTOMER_FORM_NOT_FOUND", message: "Formularversion nicht verfügbar." } });
          return;
        }
        throw error;
      }
      res.json({ data: { version } });
    } catch (error) {
      next(error);
    }
  });
  router.post(
    "/smoke-test",
    trustedOrigin(config),
    createAdminRateLimit({ max: 2 }),
    async (req, res, next) => {
      try {
        const signal = AbortSignal.any([
          clientAbortSignal(res),
          AbortSignal.timeout(GEMINI_TIMEOUT_MS),
        ]);
        const result = await runSetupSmokeTest(config, async () => {
          const version = await activeCustomerFormVersion();
          if (!/^v[1-9]\d*$/u.test(version)) throw new Error("INVALID_CUSTOMER_FORM_VERSION");
          return join(versionsDirectory, version, "dist");
        }, signal);
        for (const check of result.checks) {
          if (check.status === "error")
            req.log.warn(
              {
                event: "http-setup-check-failed",
                code: "SETUP_CHECK_FAILED",
                check: check.id,
              },
              "setup smoke test failed",
            );
        }
        res.json({ data: result });
      } catch (error) {
        next(error);
      }
    },
  );
  router.get("/mail/uncertain", async (_req, res, next) => {
    try {
      res.json({ data: await listUncertainMail() });
    } catch (error) {
      next(error);
    }
  });
  router.post(
    "/mail/uncertain/:id/confirm-sent",
    trustedOrigin(config),
    createAdminRateLimit({ max: 10 }),
    async (req, res, next) => {
      try {
        const outboxId = req.params.id;
        if (typeof outboxId !== "string" || !OUTBOX_ID.test(outboxId)) {
          throw new RequestError(
            400,
            "INVALID_MAIL_RECONCILIATION",
            "Ungültige Outbox-ID.",
          );
        }
        const result = await confirmUncertainMailSent({
          outboxId,
          actorName: String(res.locals.staffUser?.name ?? ""),
        });
        req.log.info(
          { event: "http-mail-confirmed-sent", outboxId },
          "unknown mail marked as sent",
        );
        res.json({ data: result });
      } catch (error) {
        if (error instanceof RequestError) {
          res
            .status(error.status)
            .json({ error: { code: error.code, message: error.message } });
          return;
        }
        const code = error instanceof Error ? error.message : "";
        const known = reconciliationErrors[code];
        if (known) {
          req.log.warn(
            {
              event: "http-mail-reconciliation-rejected",
              ...(typeof req.params.id === "string"
                ? { outboxId: req.params.id }
                : {}),
              code,
            },
            "mail reconciliation rejected",
          );
          res
            .status(known.status)
            .json({ error: { code, message: known.message } });
          return;
        }
        next(error);
      }
    },
  );
  return router;
}
