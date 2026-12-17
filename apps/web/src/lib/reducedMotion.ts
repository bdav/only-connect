/** Whether the device asks for reduced motion, so things move at once. */
export const prefersReducedMotion = () =>
  matchMedia('(prefers-reduced-motion: reduce)').matches;
