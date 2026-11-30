export type { CopyState } from "./collection.ts";
export { CollectionErrors, VaultError, isVaultError, type VaultErrorCode } from "./errors.ts";
export type { CardCatalog, Clock, EventStore, IdGenerator } from "./ports.ts";
export { Vault, type AddCopyIntent, type VaultDeps } from "./vault.ts";
