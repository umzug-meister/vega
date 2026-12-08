import pino from "pino";

const options = {
  base: { service: "vega" },
  formatters: {
    level: (label) => ({ level: label === "warn" ? "warning" : label }),
  },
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

// Hostinger's LiteSpeed runner captures console calls, not raw stream writes.
const consoleDestination = (method) => ({
  write: (line) => console[method](line.endsWith("\n") ? line.slice(0, -1) : line),
});
const stdout = pino(options, consoleDestination("log"));
const stderr = pino(options, consoleDestination("error"));

export function createLogger(component, { stream, diagnostic = false } = {}) {
  const root = stream ? pino(options, stream) : diagnostic ? stderr : stdout;
  return root.child({ component });
}
