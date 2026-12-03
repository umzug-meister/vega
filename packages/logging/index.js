import pino from "pino";

const options = {
  base: { service: "vega" },
  redact: {
    paths: ["req.headers", "req.body", "res.headers", "res.body", "err.stack", "err.cause"],
    remove: true,
  },
  // Keep the legacy Pino epoch field alongside the shared ISO timestamp.
  timestamp: () => {
    const now = new Date();
    return `,"time":${now.getTime()},"timestamp":"${now.toISOString()}"`;
  },
};

// Use Node's streams so hosting runtimes can intercept writes.
const stdout = pino(options, process.stdout);
const stderr = pino(options, process.stderr);

export function createLogger(component, { stream, diagnostic = false } = {}) {
  const root = stream ? pino(options, stream) : diagnostic ? stderr : stdout;
  return root.child({ component });
}
