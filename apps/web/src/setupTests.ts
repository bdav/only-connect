import '@testing-library/jest-dom';
import { configure } from '@testing-library/react';

// CI runners are slower than a laptop: give findBy and waitFor 3 seconds
// rather than 1 before they fail
configure({ asyncUtilTimeout: 3000 });

// jsdom has no modal dialogs. This only opens and closes one: the browser's
// own part, its focus, Escape and the page behind, is for the journeys
HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
HTMLDialogElement.prototype.close = function () {
  this.open = false;
};

// jsdom has no media queries: none match, as with no reduced motion. A test
// of reduced motion stubs its own (`vi.stubGlobal('matchMedia', …)`)
window.matchMedia ??= (query: string) =>
  ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }) as MediaQueryList;
