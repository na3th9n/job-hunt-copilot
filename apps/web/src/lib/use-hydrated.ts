"use client";
import { useSyncExternalStore } from "react";

const noop = () => () => {};

/** True once the page's code is running in the browser (buttons and keys work). */
export function useHydrated() {
  return useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
}
