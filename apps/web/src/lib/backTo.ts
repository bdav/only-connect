/** Where an editor's back link leads, passed in the router's location state. */
export type BackTo = { path: string; label: string };

/**
 * The back link in a location's state, if it holds one. History state
 * outlives the page that set it, so it's checked rather than trusted.
 */
export function backToFrom(state: unknown): BackTo | null {
  if (typeof state !== 'object' || state === null) return null;
  const backTo = (state as { backTo?: unknown }).backTo;
  if (typeof backTo !== 'object' || backTo === null) return null;
  const { path, label } = backTo as Record<string, unknown>;
  // Only paths within the app
  if (
    typeof path !== 'string' ||
    !path.startsWith('/') ||
    path.startsWith('//')
  )
    return null;
  if (typeof label !== 'string') return null;
  return { path, label };
}
