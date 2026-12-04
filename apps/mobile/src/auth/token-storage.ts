import type { TokenStorage } from "@convex-dev/auth/react";
import * as SecureStore from "expo-secure-store";

/**
 * Phones keep the sign-in tokens in the keychain / keystore (rule S1). Keys
 * may hold letters, digits, `.`, `-` and `_`; Convex Auth strips the rest from
 * its storage namespace. Values are never logged. (Pattern from Duality Heart.)
 */
export const tokenStorage: TokenStorage | undefined = {
  getItem: (key) => SecureStore.getItemAsync(key),
  setItem: (key, value) => SecureStore.setItemAsync(key, value),
  removeItem: (key) => SecureStore.deleteItemAsync(key),
};
