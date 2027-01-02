import { isVaultError } from "@mtg/core";
import { useEffect, useState } from "react";

/** Something public being loaded by its id: the thing, or why there is none to show. */
export type Loaded<T> = T | "loading" | "missing" | "failed";

/** Loads what is public under `id`; `load` must stay the same function between renders. */
export function useLoaded<T extends object>(
  load: (id: string) => Promise<T>,
  id: string,
): Loaded<T> {
  const [loaded, setLoaded] = useState<{ id: string; it: T | "missing" | "failed" }>();
  useEffect(() => {
    let live = true;
    load(id).then(
      (it) => {
        if (live) setLoaded({ id, it });
      },
      (error: unknown) => {
        const missing =
          isVaultError(error) &&
          (error.code === "PUBLIC_DECK_NOT_FOUND" || error.code === "PUBLIC_BINDER_NOT_FOUND");
        if (!missing) console.warn("What this link leads to could not be loaded.", error);
        if (live) setLoaded({ id, it: missing ? "missing" : "failed" });
      },
    );
    return () => {
      live = false;
    };
  }, [load, id]);
  return loaded?.id === id ? loaded.it : "loading";
}

/** What to say instead of a deck or binder that is not there. */
export const notShown = (what: "deck" | "binder", why: "loading" | "missing" | "failed"): string =>
  ({
    loading: `Loading the ${what}…`,
    missing: `There is no public ${what} at this link. Its owner may have made it private.`,
    failed: `The ${what} could not be loaded. Check your connection and try again.`,
  })[why];
