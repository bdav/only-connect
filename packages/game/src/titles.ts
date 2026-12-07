import { type ConnectionsContent } from './connections.js';
import { type SupportedRoundType } from './roundTypes.js';

/**
 * What a question's author recognises it by, worked out from its content
 * and never typed: for Connections, its connection. Null while there's
 * nothing to work it from. It gives the answer away, so lists hide it.
 */
export function questionTitle(
  roundType: SupportedRoundType,
  content: ConnectionsContent,
): string | null {
  // Each round type's ticket adds its own (plan §6.1)
  switch (roundType) {
    case 'CONNECTIONS':
      return content.connection.trim() || null;
  }
}
