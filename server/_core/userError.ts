// Only errors that are deliberately written for end users may reach the client.
// Everything else (SQL errors, driver messages, bugs) is logged server-side and replaced.

export class UserFacingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserFacingError";
  }
}

export function publicErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof UserFacingError) return error.message;
  console.error("[server] unexpected error:", error);
  return fallback;
}

/** MySQL duplicate-key detection that also works when the driver error is wrapped (`cause`). */
export function isDuplicateEntryError(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current && typeof current === "object"; depth += 1) {
    if ((current as { code?: string }).code === "ER_DUP_ENTRY") return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

export function isMissingTableError(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current && typeof current === "object"; depth += 1) {
    if ((current as { code?: string }).code === "ER_NO_SUCH_TABLE") return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}
