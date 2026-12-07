"use client";

import { useSyncExternalStore } from "react";

/**
 * Which segment the pointer is over in the segment list (index into SEGMENTS),
 * shared with the 3D cloud in the layout so hovering a row lights up its dots.
 */
let hovered: number | null = null;
const listeners = new Set<() => void>();

export function setHoveredSegment(i: number | null) {
  if (i === hovered) return;
  hovered = i;
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function useHoveredSegment() {
  return useSyncExternalStore(
    subscribe,
    () => hovered,
    () => null,
  );
}
