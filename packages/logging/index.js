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

const stdout = pino(options, pino.destination({ dest: 1, sync: true }));
const stderr = pino(options, pino.destination({ dest: 2, sync: true }));

export function createLogger(component, { stream, diagnostic = false } = {}) {
  const root = stream ? pino(options, stream) : diagnostic ? stderr : stdout;
  return root.child({ component });
}
