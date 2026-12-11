/**
 * Where the setup project keeps the seed's dev user signed in, so each
 * journey's presenter starts signed in without signing in again, which is
 * rate limited.
 */
export const PRESENTER_LOGIN = 'e2e/.auth/presenter.json';
