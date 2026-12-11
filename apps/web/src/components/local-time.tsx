"use client";
import { useSyncExternalStore } from "react";

const noop = () => () => {};

/**
 * Shows a timestamp in the viewer's own time zone. The server doesn't know
 * that zone, so it renders nothing and the browser fills the time in.
 */
export function LocalTime({ iso }: { iso: string }) {
  const text = useSyncExternalStore(
    noop,
    () => new Date(iso).toLocaleString(),
    () => "",
  );
  return <time dateTime={iso}>{text}</time>;
}
