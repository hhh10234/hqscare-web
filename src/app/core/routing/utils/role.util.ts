/**
 * Evaluates whether a user's assigned role satisfies a route's required role restrictions.
 *
 * @param userRole - The authenticated user's current role string, or null/undefined if unauthenticated.
 * @param allowedRoles - An optional array of permitted role strings for accessing the route.
 * @returns True if the user has an allowed role or if no role restriction is configured; otherwise false.
 */
export function hasRole(
  userRole: string | null | undefined,
  allowedRoles?: readonly string[],
): boolean {
  if (!allowedRoles || allowedRoles.length === 0) {
    return true;
  }
  if (!userRole) {
    return false;
  }
  return allowedRoles.includes(userRole);
}
