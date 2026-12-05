/** Shared motion settings for JS-driven animations (CSS ones live in index.css). */
export const EASE_OUT = "cubic-bezier(0.2, 0, 0, 1)";

export const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
