import type { TokenStorage } from "@convex-dev/auth/react";

/** The web build keeps tokens in localStorage, Convex Auth's default (shared by every tab). */
export const tokenStorage: TokenStorage | undefined = undefined;
