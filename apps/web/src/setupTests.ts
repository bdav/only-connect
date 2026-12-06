import '@testing-library/jest-dom';
import { configure } from '@testing-library/react';

// CI runners are slower than a laptop: give findBy and waitFor 3 seconds
// rather than 1 before they fail
configure({ asyncUtilTimeout: 3000 });
