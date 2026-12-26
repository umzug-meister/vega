import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import cors from "cors";
import express, { type ErrorRequestHandler } from "express";
import helmet from "helmet";
import { pinoHttp, type Options as HttpLogOptions } from "pino-http";
import { APIError } from "better-auth/api";
import { fromNodeHeaders, toNodeHandler } from "better-auth/node";
import { isValidEmailAddress } from "@vega/domain";
import { createLogger } from "@vega/logging";
import {
  createAuth,
  forwardTrustedClientIpToBetterAuth,
} from "./auth-config.js";
import { requireAdmin, requireCompletedStaff } from "./auth-middleware.js";
import {
  createAdminRateLimit,
  createAssetRateLimit,
  createProfileEmailRateLimit,
} from "./http-rate-limit.js";
import type { AppConfig } from "./config.js";
import { isSafeDiagnosticCode } from "./error-diagnostics.js";
import { prisma } from "./prisma.js";
import {
  meetsPasswordPolicy,
  PASSWORD_POLICY_MESSAGE,
} from "./password-policy.js";
import { createOrderRouter } from "./orders/order-routes.js";
import { createCatalogRouter } from "./catalog/catalog-routes.js";
import { createAdminOrderRouter } from "./orders/admin-order-routes.js";
import { createCreditNoteRouter } from "./invoices/credit-note-routes.js";
import { createInvoiceRouter } from "./invoices/invoice-routes.js";
import { createReminderRouter } from "./invoices/reminder-routes.js";
import { createUploadRouter } from "./uploads/upload-routes.js";
import { createUploadService, UploadError } from "./uploads/upload-service.js";
import { createCustomerFormRouter } from "./customer-form-routes.js";
import { createSettingsRouter } from "./settings/settings-routes.js";
import { createConfiguredInboxRouter } from "./inbox/inbox-routes.js";
import { createConfiguredNoteAnalysisRouter } from "./orders/note-analysis-routes.js";
import { createMaintenanceRouter } from "./maintenance/maintenance-routes.js";
import { activeCustomerFormVersion, customerFormEntry } from "./maintenance/customer-form-versions.js";
import { createRouteRouter } from "./maps/route-routes.js";
import { createAdminPlacesRouter } from "./maps/admin-places-routes.js";
import { createStaffRouter } from "./staff/staff-routes.js";
import { readOrderSourceStatistics } from "./maintenance/order-source-statistics.js";
import {
  loadSignature,
  validateSignatureColor,
  validateSignatureName,
} from "./staff/signature-name.js";

const adminBuild = fileURLToPath(new URL("../../admin/dist", import.meta.url));
const defaultCustomerFormVersions = fileURLToPath(new URL("../../customer-form", import.meta.url));

export function createApp(
  config: AppConfig,
  dependencies: {
    auth?: ReturnType<typeof createAuth>;
    logStream?: HttpLogOptions["stream"];
    customerFormVersions?: string;
  } = {},
) {
  const app = express();
  const customerFormVersions = dependencies.customerFormVersions ?? defaultCustomerFormVersions;
  // Operator-approved single-hop assumption; limitations: docs/operations.md.
  app.set("trust proxy", 1);
  const auth = dependencies.auth ?? createAuth(config);
  const httpLog = createLogger("http", dependencies.logStream ? { stream: dependencies.logStream } : undefined);
  const loggedErrorResponses = new WeakSet();
  app.disable("x-powered-by");

  app.use((req, res, next) => {
    const requestId = randomUUID();
    res.setHeader("X-Request-ID", requestId);
    res.locals.requestId = requestId;
    next();
  });
  app.use(
    pinoHttp(
      {
        logger: httpLog,
        level: "warn",
        customLogLevel: (_req, res, error) =>
          loggedErrorResponses.has(res) ? "silent"
            : error || res.statusCode >= 500 ? "error" : "info",
        customSuccessObject: (_req, _res, fields) => ({ ...fields, event: "http-request-completed" }),
        customErrorObject: (_req, _res, _error, fields) => ({ ...fields, event: "http-request-failed" }),
        customProps: (_req, res) => ({ requestId: res.locals.requestId }),
        genReqId: (_req, res) => String(res.locals.requestId),
        serializers: {
          req: (req) => ({
            id: req.id,
            method: req.method,
            url: safeRequestPath(String(req.url ?? "")),
          }),
          res: (res) => ({ statusCode: res.statusCode }),
          // Never serialize messages, causes or arbitrary properties: they can
          // contain submitted JSON, Prisma arguments or provider credentials.
          err: (error) => errorDiagnostics(error),
        },
      },
    ),
  );
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          baseUri: ["'self'"],
          connectSrc: [
            "'self'",
            ...(config.gcs ? ["https://storage.googleapis.com"] : []),
          ],
          fontSrc: ["'self'", "data:"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
          imgSrc: [
            "'self'",
            "data:",
            "blob:",
            "http:",
            "https:",
            ...(config.gcs ? ["https://storage.googleapis.com"] : []),
          ],
          objectSrc: ["'none'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
        },
      },
    }),
  );
  app.use(
    cors({
      credentials: true,
      origin(origin, callback) {
        // Requests without an Origin (e.g. health probes) are not browser CORS requests.
        callback(
          null,
          origin === undefined || config.corsAllowedOrigins.includes(origin),
        );
      },
    }),
  );

  // Resolve the IP with Express's explicitly trusted one-hop proxy policy.
  // Always overwrite any client-supplied value before Better Auth reads it.
  app.use("/api/auth", forwardTrustedClientIpToBetterAuth);
  // Better Auth must receive the unconsumed request stream before express.json().
  app.all("/api/auth/*splat", toNodeHandler(auth));
  app.use(express.json({ limit: "1mb" }));

  app.get("/health", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json({ status: "ok", service: "vega" });
  });

  app.get("/api/admin/session", async (req, res, next) => {
    try {
      const session = await auth.api.getSession({
        headers: fromNodeHeaders(req.headers),
      });
      if (!session) {
        res.status(401).json({
          error: {
            code: "UNAUTHENTICATED",
            message: "Bitte melden Sie sich an.",
          },
        });
        return;
      }

      res.setHeader("Cache-Control", "no-store");
      res.json({
        data: {
          user: {
            id: session.user.id,
            name: session.user.name,
            email: session.user.email,
            role: session.user.role,
            mustChangePassword: session.user.mustChangePassword,
            twoFactorEnabled: session.user.twoFactorEnabled,
            blocked: session.user.blocked,
          },
        },
      });
    } catch (error) {
      next(error);
    }
  });

  app.use(createOrderRouter(auth, config));
  app.use(createCatalogRouter(auth, config));
  app.use("/api/customer-form", createCustomerFormRouter(config));
  app.use("/api/public/uploads", createUploadRouter(config));

  app.post("/api/admin/auth/initial-password", async (req, res, next) => {
    try {
      const session = await auth.api.getSession({
        headers: fromNodeHeaders(req.headers),
      });
      if (!session) {
        res.status(401).json({
          error: {
            code: "UNAUTHENTICATED",
            message: "Bitte melden Sie sich an.",
          },
        });
        return;
      }
      if (!session.user.mustChangePassword) {
        res.status(409).json({
          error: {
            code: "PASSWORD_CHANGE_NOT_REQUIRED",
            message: "Ein initialer Passwortwechsel ist nicht erforderlich.",
          },
        });
        return;
      }
      if (session.user.blocked) {
        res.status(403).json({
          error: {
            code: "ACCOUNT_BLOCKED",
            message: "Dieses Konto ist gesperrt.",
          },
        });
        return;
      }

      const body = req.body as {
        currentPassword?: unknown;
        newPassword?: unknown;
      };
      if (
        typeof body?.currentPassword !== "string" ||
        typeof body.newPassword !== "string" ||
        !meetsPasswordPolicy(body.newPassword) ||
        body.currentPassword === body.newPassword
      ) {
        res.status(400).json({
          error: {
            code: "INVALID_PASSWORD",
            message: `${PASSWORD_POLICY_MESSAGE} Das neue Passwort muss sich außerdem vom Initialpasswort unterscheiden.`,
          },
        });
        return;
      }

      let passwordChangeHeaders: Headers;
      try {
        const changed = await auth.api.changePassword({
          body: {
            currentPassword: body.currentPassword,
            newPassword: body.newPassword,
            revokeOtherSessions: true,
          },
          headers: fromNodeHeaders(req.headers),
          returnHeaders: true,
        });
        passwordChangeHeaders = changed.headers;
      } catch (error) {
        if (!(error instanceof APIError) || error.statusCode >= 500)
          throw error;
        res.status(400).json({
          error: {
            code: "PASSWORD_CHANGE_FAILED",
            message: "Das Passwort konnte nicht geändert werden.",
          },
        });
        return;
      }

      await prisma.user.update({
        where: { id: session.user.id },
        data: { mustChangePassword: false },
      });
      // changePassword revokes every old session and issues a replacement.
      // Forward its cookies so the confirmed browser can continue TOTP setup.
      for (const cookie of passwordChangeHeaders.getSetCookie())
        res.append("Set-Cookie", cookie);
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: { passwordChanged: true } });
    } catch (error) {
      next(error);
    }
  });

  // Every future admin API is denied until the password and mandatory TOTP setup are complete.
  // The per-staff limiter runs after authentication so anonymous requests keep
  // their 401/403 responses and only completed staff consume quota.
  app.use("/api/admin", requireCompletedStaff(auth));
  app.use("/api/admin", createAdminRateLimit());
  app.use(
    "/api/admin/maintenance",
    requireAdmin(auth),
    createMaintenanceRouter(config, customerFormVersions),
  );
  app.use(
    "/api/admin/settings",
    requireAdmin(auth),
    createSettingsRouter(config),
  );
  app.use("/api/admin/inbox", createConfiguredInboxRouter(config));
  app.use("/api/admin/note-analysis", createConfiguredNoteAnalysisRouter(config));
  app.use(
    "/api/admin/staff",
    requireAdmin(auth),
    createStaffRouter(auth, config),
  );
  app.use("/api/admin/places", createAdminPlacesRouter(config));
  app.use("/api/admin/routes", createRouteRouter(config));
  app.get("/api/admin/order-source-statistics", async (_req, res, next) => {
    try {
      res.setHeader("Cache-Control", "no-store");
      res.json({ data: await readOrderSourceStatistics() });
    } catch (error) {
      next(error);
    }
  });
  app.get("/api/admin/orders/:orderNumber/images", async (req, res, next) => {
    try {
      const orderNumber = Number(req.params.orderNumber);
      if (!Number.isSafeInteger(orderNumber) || orderNumber < 1)
        return res.status(400).json({
          error: {
            code: "INVALID_ORDER_NUMBER",
            message: "Ungültige Auftragsnummer.",
          },
        });
      const order = await prisma.order.findUnique({
        where: { orderNumber },
        select: { id: true },
      });
      if (!order)
        return res.status(404).json({
          error: {
            code: "ORDER_NOT_FOUND",
            message: "Auftrag nicht gefunden.",
          },
        });
      const uploads = createUploadService(config);
      if (!uploads)
        return res.status(503).json({
          error: {
            code: "UPLOADS_UNAVAILABLE",
            message: "Der Bildspeicher ist noch nicht eingerichtet.",
          },
        });
      res.setHeader("Cache-Control", "no-store");
      return res.json({ data: await uploads.list(order.id) });
    } catch (error) {
      if (error instanceof UploadError) {
        req.log.warn({ event: "http-image-read-failed", code: error.code }, "image storage read failed");
        return res
          .status(error.status)
          .json({ error: { code: error.code, message: error.message } });
      }
      next(error);
      return;
    }
  });
  app.use("/api/admin/orders", createAdminOrderRouter(config));
  app.use(
    "/api/admin/invoices",
    requireAdmin(auth),
    createInvoiceRouter(config),
  );
  app.use(
    "/api/admin/credits",
    requireAdmin(auth),
    createCreditNoteRouter(config),
  );
  app.use(
    "/api/admin/reminders",
    requireAdmin(auth),
    createReminderRouter(config),
  );

  app.get("/api/admin/profile/signature", async (_req, res, next) => {
    try {
      const staffUser = res.locals.staffUser as { id: string };
      res.setHeader("Cache-Control", "no-store");
      res.json({
        data: await loadSignature(staffUser.id),
      });
    } catch (error) {
      next(error);
    }
  });

  app.put("/api/admin/profile/signature", async (req, res, next) => {
    try {
      const input = validateSignatureName(
        (req.body as { signatureName?: unknown } | undefined)?.signatureName,
      );
      const color = validateSignatureColor(
        (req.body as { signatureColor?: unknown } | undefined)?.signatureColor,
      );
      if (!input.ok) {
        res.status(400).json({
          error: { code: "INVALID_SIGNATURE_NAME", message: input.message },
        });
        return;
      }
      if (!color.ok) {
        res.status(400).json({
          error: { code: "INVALID_SIGNATURE_COLOR", message: color.message },
        });
        return;
      }
      const staffUser = res.locals.staffUser as { id: string };
      await prisma.user.update({
        where: { id: staffUser.id },
        data: { signatureName: input.value, signatureColor: color.value },
      });
      res.setHeader("Cache-Control", "no-store");
      res.json({
        data: { signatureName: input.value, signatureColor: color.value },
      });
    } catch (error) {
      next(error);
    }
  });

  app.post(
    "/api/admin/profile/email",
    createProfileEmailRateLimit(),
    async (req, res, next) => {
      try {
        const origin = req.headers.origin;
        if (
          origin !== undefined &&
          !config.betterAuthTrustedOrigins.includes(origin)
        ) {
          res.status(403).json({
            error: {
              code: "INVALID_ORIGIN",
              message: "Ungültige Anfrage-Origin.",
            },
          });
          return;
        }
        const body = req.body as { email?: unknown; currentPassword?: unknown };
        const email =
          typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
        if (
          !isValidEmail(email) ||
          typeof body.currentPassword !== "string" ||
          body.currentPassword.length === 0
        ) {
          res.status(400).json({
            error: {
              code: "INVALID_EMAIL_CHANGE",
              message:
                "Bitte geben Sie eine gültige E-Mail-Adresse und Ihr aktuelles Passwort ein.",
            },
          });
          return;
        }

        const headers = fromNodeHeaders(req.headers);
        try {
          await auth.api.verifyPassword({
            body: { password: body.currentPassword },
            headers,
          });
        } catch (error) {
          if (!(error instanceof APIError) || error.statusCode >= 500)
            throw error;
          res.status(400).json({
            error: {
              code: "PASSWORD_CONFIRMATION_FAILED",
              message: "Das aktuelle Passwort ist nicht korrekt.",
            },
          });
          return;
        }

        const staffUser = res.locals.staffUser as { id: string; email: string };
        if (staffUser.email.toLowerCase() === email) {
          res.status(409).json({
            error: {
              code: "EMAIL_UNCHANGED",
              message: "Diese E-Mail-Adresse ist bereits hinterlegt.",
            },
          });
          return;
        }
        try {
          await prisma.user.update({
            where: { id: staffUser.id },
            data: { email },
          });
        } catch (error) {
          if (isUniqueConstraintError(error)) {
            res.status(409).json({
              error: {
                code: "EMAIL_ALREADY_IN_USE",
                message: "Diese E-Mail-Adresse wird bereits verwendet.",
              },
            });
            return;
          }
          throw error;
        }
        // A mail-address change affects a recovery factor: retain only the current confirmed session.
        await auth.api.revokeOtherSessions({ headers });
        res.setHeader("Cache-Control", "no-store");
        res.json({ data: { email } });
      } catch (error) {
        next(error);
      }
    },
  );

  // Loader, static builds, and SPA entry routes touch the filesystem on every
  // request. The IP-keyed limiter keeps repeated asset fetching from becoming
  // a local availability vector without changing assets or loader contracts.
  const assetRateLimit = createAssetRateLimit();
  app.get(
    "/customer-form/loader.js",
    assetRateLimit,
    async (_req, res, next) => {
      try {
        res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
        res.setHeader("Cache-Control", "no-store");
        const version = await activeCustomerFormVersion();
        const entry = await customerFormEntry(customerFormVersions, version);
        const base = new URL(`/customer-form/${version}/`, config.appBaseUrl);
        const asset = new URL(entry.file, base).href;
        const css = (entry.css ?? []).map((file) => new URL(file, base).href);
        res.type("text/javascript").send(`(() => {
const script = document.currentScript;
if (!script) throw new Error("Vega loader must be loaded as a script");
const target = script.dataset.target ? document.getElementById(script.dataset.target) : null;
const root = target || document.createElement("div");
root.id = "vega-customer-form";
root.dataset.apiBase = ${JSON.stringify(config.appBaseUrl.origin)};
if (!target) script.after(root);
for (const href of ${JSON.stringify(css)}) {
  const link = document.createElement("link"); link.rel = "stylesheet"; link.href = href; document.head.append(link);
}
import(${JSON.stringify(asset)}).catch(() => { root.textContent = "Das Umzugsformular konnte nicht geladen werden. Bitte laden Sie die Seite erneut."; });
})();`);
        return;
      } catch (error) {
        next(error);
      }
    },
  );
  app.use(
    "/customer-form/:version",
    assetRateLimit,
    (req, res, next) => {
      res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
      const version = req.params.version;
      if (typeof version !== "string" || !/^v[1-9]\d*$/u.test(version)) return next();
      return express.static(join(customerFormVersions, version, "dist"), {
        setHeaders(response, path) {
          if (path.endsWith("index.html")) response.setHeader("Cache-Control", "no-store");
        },
      })(req, res, next);
    },
  );
  app.get(/^\/customer-form\/?$/, assetRateLimit, async (_req, res, next) => {
    try {
      res.setHeader("Cache-Control", "no-store");
      const version = await activeCustomerFormVersion();
      await customerFormEntry(customerFormVersions, version);
      res.sendFile(join(customerFormVersions, version, "dist", "index.html"));
    } catch (error) {
      next(error);
    }
  });

  app.use(
    assetRateLimit,
    express.static(adminBuild, {
      index: false,
      fallthrough: true,
      setHeaders(res, path) {
        if (path.endsWith("/sw.js") || path.endsWith("/manifest.webmanifest"))
          res.setHeader("Cache-Control", "no-cache");
      },
    }),
  );
  app.get("/", assetRateLimit, async (req, res, next) => {
    try {
      const session = await auth.api.getSession({
        headers: fromNodeHeaders(req.headers),
      });
      if (!session) {
        res.redirect(302, "/login");
        return;
      }
      if (!existsSync(`${adminBuild}/index.html`)) return next();
      res.sendFile(`${adminBuild}/index.html`);
    } catch (error) {
      next(error);
    }
  });
  app.get("/login", assetRateLimit, async (req, res, next) => {
    try {
      const session = await auth.api.getSession({
        headers: fromNodeHeaders(req.headers),
      });
      if (session) {
        res.redirect(302, "/");
        return;
      }
      if (!existsSync(`${adminBuild}/index.html`)) return next();
      res.sendFile(`${adminBuild}/index.html`);
    } catch (error) {
      next(error);
    }
  });
  app.get("/two-factor", assetRateLimit, (_req, res, next) => {
    if (!existsSync(`${adminBuild}/index.html`)) return next();
    res.sendFile(`${adminBuild}/index.html`);
  });
  app.get(
    ["/forgot-password", "/reset-password", "/maintenance", "/statistics"],
    assetRateLimit,
    (_req, res, next) => {
      if (!existsSync(`${adminBuild}/index.html`)) return next();
      return res.sendFile(`${adminBuild}/index.html`);
    },
  );
  app.get(/^\/admin\/?$/, assetRateLimit, (_req, res) =>
    res.redirect(302, "/"),
  );

  app.get(
    /^(?!\/api(?:\/|$))(?!\/health(?:\/|$))(?!\/customer-form(?:\/|$))(?!\/assets(?:\/|$)).*/,
    assetRateLimit,
    (req, res, next) => {
      if (!req.accepts("html") || !existsSync(`${adminBuild}/index.html`))
        return next();
      res.status(404).sendFile(`${adminBuild}/index.html`);
    },
  );

  app.use((_req, res) => {
    res
      .status(404)
      .json({ error: { code: "NOT_FOUND", message: "Route nicht gefunden." } });
  });

  const errorHandler: ErrorRequestHandler = (error, req, res, _next) => {
    const requestId = String(res.locals.requestId ?? "unbekannt");
    const failure = requestFailure(error);
    const diagnostics =
      failure.status >= 500 ? errorDiagnostics(error) : undefined;
    const metadata = {
      event: failure.status < 500 ? "http-request-rejected" : "http-request-failed",
      code: failure.code,
      statusCode: failure.status,
      ...diagnostics,
      ...safeFailureContext(res.locals.failureContext),
    };
    const message = failureLogMessage(failure, diagnostics);
    if (failure.status < 500) req.log.warn(metadata, message);
    else req.log.error(metadata, message);
    loggedErrorResponses.add(res);
    res.status(failure.status).json({
      error: { code: failure.code, message: failure.message, requestId },
    });
  };
  app.use(errorHandler);

  return app;
}

function errorDiagnostics(error: unknown): {
  errorName?: string;
  errorReason?: string;
  errorCode?: string;
  databaseErrorCode?: string;
  databaseErrorState?: string;
  prismaMeta?: { modelName?: string; target?: string[] };
  errorFrames?: string[];
} {
  if (typeof error !== "object" || error === null) return {};
  const value = error as {
    name?: unknown;
    code?: unknown;
    meta?: unknown;
    stack?: unknown;
  };
  const diagnostics: ReturnType<typeof errorDiagnostics> = {};

  if (
    typeof value.name === "string" &&
    /^[A-Za-z][A-Za-z0-9_.]{0,79}$/u.test(value.name)
  ) {
    diagnostics.errorName = value.name;
  }

  if (typeof value.code === "string" && isSafeDiagnosticCode(value.code)) {
    diagnostics.errorCode = value.code;
  }

  const reason = classifyError(value.name);
  if (reason) diagnostics.errorReason = reason;

  if (
    diagnostics.errorCode?.startsWith("P") &&
    typeof value.meta === "object" &&
    value.meta !== null
  ) {
    const meta = value.meta as {
      modelName?: unknown;
      target?: unknown;
      driverAdapterError?: unknown;
    };
    // P2039 is Prisma's fallback for unmapped driver errors. The original
    // numeric database code and SQLSTATE are safe infrastructure diagnostics
    // and are required to tell e.g. lock timeouts from collation conflicts.
    if (
      typeof meta.driverAdapterError === "object" &&
      meta.driverAdapterError !== null
    ) {
      const adapter = meta.driverAdapterError as { cause?: unknown };
      if (typeof adapter.cause === "object" && adapter.cause !== null) {
        const cause = adapter.cause as {
          originalCode?: unknown;
          state?: unknown;
        };
        const originalCode =
          typeof cause.originalCode === "number"
            ? String(cause.originalCode)
            : cause.originalCode;
        if (
          typeof originalCode === "string" &&
          /^\d{1,6}$/u.test(originalCode)
        ) {
          diagnostics.databaseErrorCode = originalCode;
        }
        if (
          typeof cause.state === "string" &&
          /^[A-Z0-9]{5}$/u.test(cause.state)
        ) {
          diagnostics.databaseErrorState = cause.state;
        }
      }
    }
    const prismaMeta: NonNullable<typeof diagnostics.prismaMeta> = {};
    if (
      typeof meta.modelName === "string" &&
      /^[A-Za-z][A-Za-z0-9_]{0,63}$/u.test(meta.modelName)
    ) {
      prismaMeta.modelName = meta.modelName;
    }
    const target =
      typeof meta.target === "string" ? [meta.target] : meta.target;
    if (
      Array.isArray(target) &&
      target.length <= 16 &&
      target.every(
        (entry): entry is string =>
          typeof entry === "string" &&
          /^[A-Za-z][A-Za-z0-9_]{0,63}$/u.test(entry),
      )
    ) {
      prismaMeta.target = target;
    }
    if (Object.keys(prismaMeta).length > 0) diagnostics.prismaMeta = prismaMeta;
  }

  if (typeof value.stack === "string") {
    const frames = value.stack
      .split("\n")
      .slice(1)
      .flatMap((line) => {
        const match = line.match(
          /(?:^|[/\\])apps[/\\]server[/\\](?:src|dist)[/\\]([^()]+?):(\d+):(\d+)\)?\s*$/u,
        );
        return match
          ? [
              `apps/server/${match[0].includes("/dist/") ? "dist" : "src"}/${match[1]}:${match[2]}:${match[3]}`,
            ]
          : [];
      });
    if (frames.length > 0)
      diagnostics.errorFrames = [...new Set(frames)].slice(0, 8);
  }

  return diagnostics;
}

/** Stable, non-sensitive category for common server-side failures. */
function classifyError(name: unknown): string | undefined {
  if (typeof name !== "string") return undefined;
  switch (name) {
    case "PrismaClientValidationError":
      return "database-input-validation";
    case "PrismaClientKnownRequestError":
      return "database-request-rejected";
    case "PrismaClientUnknownRequestError":
      return "database-request-failed";
    case "PrismaClientInitializationError":
      return "database-unavailable";
    case "PrismaClientRustPanicError":
      return "database-engine-failure";
    case "MailDeliveryError":
      return "mail-delivery-failure";
    case "UploadError":
      return "upload-failure";
    case "ProviderUnreachableError":
      return "provider-unreachable";
    case "PlacesProviderError":
      return "provider-rejected";
    case "AbortError":
    case "TimeoutError":
      return "timeout";
    default:
      return undefined;
  }
}

/**
 * Only server-side, whitelisted primitive diagnostics. Free-form strings are
 * limited to token-like values so customer data cannot leak through a route's
 * failure context.
 */
function safeFailureContext(
  value: unknown,
): Record<string, string | number | boolean> {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return {};
  const result: Record<string, string | number | boolean> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (Object.keys(result).length >= 12) break;
    if (!/^[a-zA-Z][a-zA-Z0-9]{0,31}$/u.test(key)) continue;
    if (
      typeof entry === "boolean" ||
      (typeof entry === "number" && Number.isFinite(entry))
    ) {
      result[key] = entry;
    } else if (
      typeof entry === "string" &&
      /^[a-zA-Z0-9._:-]{1,64}$/u.test(entry)
    ) {
      result[key] = entry;
    }
  }
  return result;
}

/**
 * Keeps the log message itself useful in simple log viewers. The dynamic parts
 * come only from whitelisted error metadata, never from error messages.
 */
function failureLogMessage(
  failure: { status: number; code: string },
  diagnostics?: ReturnType<typeof errorDiagnostics>,
): string {
  if (failure.status < 500) return `request rejected: ${failure.code}`;
  const details = [
    diagnostics?.errorName,
    diagnostics?.errorReason,
    diagnostics?.errorCode,
    diagnostics?.databaseErrorCode
      ? `MariaDB ${diagnostics.databaseErrorCode}`
      : undefined,
  ]
    .filter(
      (value): value is string =>
        typeof value === "string" && value !== "" && value !== "Error",
    )
    .filter((value, index, all) => all.indexOf(value) === index);
  return details.length > 0
    ? `request failed: ${failure.code} (${details.join(", ")})`
    : `request failed: ${failure.code}`;
}

function safeRequestPath(url: string): string {
  const path = url.split(/[?#]/u, 1)[0] ?? "";
  return path.replace(/^(\/api\/auth\/reset-password\/)[^/]+/iu, "$1[redacted]");
}

function requestFailure(error: unknown): {
  status: number;
  code: string;
  message: string;
} {
  const type =
    typeof error === "object" && error !== null && "type" in error
      ? error.type
      : undefined;
  switch (type) {
    case "entity.parse.failed":
      return {
        status: 400,
        code: "INVALID_JSON",
        message: "Ungültige JSON-Anfrage.",
      };
    case "entity.too.large":
      return {
        status: 413,
        code: "PAYLOAD_TOO_LARGE",
        message: "Die Anfrage ist zu groß.",
      };
    case "encoding.unsupported":
    case "charset.unsupported":
      return {
        status: 415,
        code: "UNSUPPORTED_ENCODING",
        message: "Die Zeichen- oder Inhaltskodierung wird nicht unterstützt.",
      };
    case "request.aborted":
    case "request.size.invalid":
      return {
        status: 400,
        code: "INVALID_REQUEST",
        message: "Die Anfrage ist unvollständig oder ungültig.",
      };
    default:
      return {
        status: 500,
        code: "INTERNAL_SERVER_ERROR",
        message: "Interner Serverfehler.",
      };
  }
}

function isValidEmail(value: string): boolean {
  return isValidEmailAddress(value);
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "P2002"
  );
}
