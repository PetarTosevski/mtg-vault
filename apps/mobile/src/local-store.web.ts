import type { LocalStore } from "./local-store.ts";

/** In the browser: localStorage, which every tab of the site shares. */
export const localStore: LocalStore = {
  get: (key) => Promise.resolve(localStorage.getItem(key)),
  set: (key, value) => {
    localStorage.setItem(key, value);
    return Promise.resolve();
  },
  remove: (key) => {
    localStorage.removeItem(key);
    return Promise.resolve();
  },
};
