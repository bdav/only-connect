import { type HostAction } from 'game';

/** What the presenter gives each of its controls to act through. */
export type HostControls = {
  /** Whether an action can be taken now */
  can: (action: HostAction) => boolean;
  take: (action: HostAction) => Promise<void>;
};
