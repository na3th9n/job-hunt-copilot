"use client";
/** The demo's "database": one object in the visitor's browser. A refresh starts it over. */
import { useLayoutEffect, useState, useSyncExternalStore } from "react";
import { makeSeed, type DemoState } from "./seed";

let state: DemoState | null = null;
let version = 0;
const listeners = new Set<() => void>();

export const getDemo = () => (state ??= makeSeed());

export function setDemo(change: (s: DemoState) => Partial<DemoState>) {
  state = { ...getDemo(), ...change(getDemo()) };
  version++;
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** Only call from screens, which the demo shell draws in the browser. */
export const useDemo = () => useSyncExternalStore(subscribe, getDemo, getDemo);

/**
 * A key for views that copy their props into state. Next keeps a page you left
 * mounted but hidden, and runs its effects again when you come back: if the demo
 * changed in between, the new key redraws the view from the current data.
 */
export function useKeyWhenShown() {
  const [key, setKey] = useState(version);
  // On purpose: this runs each time the hidden page is shown again.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useLayoutEffect(() => setKey(version), []);
  return key;
}

let n = 0;
export const newId = (kind: string) => `${kind}-new-${++n}`;
