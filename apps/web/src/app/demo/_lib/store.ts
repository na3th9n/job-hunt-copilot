"use client";
/** The demo's "database": one object in the visitor's browser. A refresh starts it over. */
import { useSyncExternalStore } from "react";
import { makeSeed, type DemoState } from "./seed";

let state: DemoState | null = null;
const listeners = new Set<() => void>();

export const getDemo = () => (state ??= makeSeed());

export function setDemo(change: (s: DemoState) => Partial<DemoState>) {
  state = { ...getDemo(), ...change(getDemo()) };
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** Only call from screens, which the demo shell draws in the browser. */
export const useDemo = () => useSyncExternalStore(subscribe, getDemo, getDemo);

let n = 0;
export const newId = (kind: string) => `${kind}-new-${++n}`;
