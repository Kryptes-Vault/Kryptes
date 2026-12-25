import { type ComponentType, lazy } from "react";

/** After an update, a tab that was already open asks for page files that are gone. Loading the page again fetches the new ones, once. */
const RELOADED = "kryptes-reloaded";
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the same bound React uses for lazy()
export const page = <T extends ComponentType<any>>(load: () => Promise<{ default: T }>) =>
  lazy(() =>
    load().then(
      (m) => (sessionStorage.removeItem(RELOADED), m),
      (e: unknown) => {
        if (sessionStorage.getItem(RELOADED)) throw e;
        sessionStorage.setItem(RELOADED, "1");
        window.location.reload();
        return new Promise<never>(() => {});
      },
    ),
  );
