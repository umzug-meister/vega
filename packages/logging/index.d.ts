import type { DestinationStream, Logger } from "pino";

export function createLogger(
  component: string,
  options?: { stream?: DestinationStream; diagnostic?: boolean },
): Logger;
