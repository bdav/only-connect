/**
 * Whether an email is the administrator's: listed in `ADMIN_EMAILS`,
 * comma-separated, trimmed and case-insensitive. Unset, nobody is.
 */
export function isAdmin(email: string): boolean {
  return (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((listed) => listed.trim().toLowerCase())
    .filter(Boolean)
    .includes(email.toLowerCase());
}
