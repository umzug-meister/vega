/** Whitelisted provider/database codes that are safe to log. Never free-form messages. */
export function isSafeDiagnosticCode(code: string): boolean {
  return (
    /^P\d{4}$/u.test(code) ||
    /^ER_[A-Z0-9_]{1,60}$/u.test(code) ||
    /^ERR_[A-Z0-9_]{1,60}$/u.test(code) ||
    /^E[A-Z0-9_]{3,60}$/u.test(code)
  );
}
