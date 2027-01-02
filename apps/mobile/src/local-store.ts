import Storage from "expo-sqlite/kv-store";

/** Small things this device keeps for itself (a goldfish game), by key. */
export interface LocalStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

/** On phones: expo-sqlite's key-value store, through its async API. */
export const localStore: LocalStore = {
  get: (key) => Storage.getItemAsync(key),
  set: (key, value) => Storage.setItemAsync(key, value),
  remove: async (key) => {
    await Storage.removeItemAsync(key);
  },
};
