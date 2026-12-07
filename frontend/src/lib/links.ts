/** Link that opens the assistant with a question already asked (008 §2). */
export function strategyHref(question: string) {
  return `/assistant?q=${encodeURIComponent(question)}`;
}
