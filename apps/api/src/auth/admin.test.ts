import { afterEach, describe, expect, it, vi } from 'vitest';
import { isAdmin } from './admin.js';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('isAdmin', () => {
  it('makes nobody the administrator while ADMIN_EMAILS is unset', () => {
    vi.stubEnv('ADMIN_EMAILS', undefined);

    expect(isAdmin('anyone@example.com')).toBe(false);
    expect(isAdmin('')).toBe(false);
  });

  it('reads a comma-separated list, ignoring spaces and case', () => {
    vi.stubEnv('ADMIN_EMAILS', ' First@Example.com , second@example.com,');

    expect(isAdmin('first@example.com')).toBe(true);
    expect(isAdmin('SECOND@example.com')).toBe(true);
    expect(isAdmin('third@example.com')).toBe(false);
  });
});
