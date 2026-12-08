export class ConfigurationError extends Error {
  constructor(readonly setting: string, message: string) {
    super(message);
  }
}
