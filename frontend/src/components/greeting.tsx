"use client";

import { useSyncExternalStore } from "react";

const GREETINGS = ["Welcome back", "Hi there", "Good to see you", "Hello again"];

function timeOfDay(hour: number) {
  return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}

// Picked once per page load, in the browser, so it uses the viewer's own clock.
let picked: string | null = null;
function pick() {
  if (picked === null) {
    const options = [...GREETINGS, timeOfDay(new Date().getHours())];
    picked = options[Math.floor(Math.random() * options.length)];
  }
  return picked;
}

const noop = () => () => {};

/** Overview heading: a short greeting that changes from visit to visit. */
export function Greeting() {
  const text = useSyncExternalStore(noop, pick, () => "Welcome back");
  return <h1 className="mb-10 text-3xl font-semibold tracking-[-0.03em] md:text-4xl">{text}</h1>;
}
