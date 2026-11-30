// Rule E1: one `as const` object per domain, code → default message.
// Tests and UI check the code, never the message (E3).

export const CollectionErrors = {
  COPY_NOT_FOUND: "That copy is not in the collection.",
  COPY_ALREADY_EXISTS: "That copy is already in the collection.",
  PRINTING_UNKNOWN: "That printing is not in the card catalog.",
} as const satisfies Record<string, string>;

const ALL = { ...CollectionErrors } as const;

export type VaultErrorCode = keyof typeof ALL;

export class VaultError extends Error {
  readonly code: VaultErrorCode;

  constructor(code: VaultErrorCode, message: string = ALL[code]) {
    super(message);
    this.name = "VaultError";
    this.code = code;
  }
}

export function isVaultError(error: unknown, code?: VaultErrorCode): error is VaultError {
  return error instanceof VaultError && (code === undefined || error.code === code);
}
