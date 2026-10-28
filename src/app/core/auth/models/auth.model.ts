/**
 * Authentication state of the active session.
 * - 'checking': initial state while session state is being bootstrapped or reconciled.
 * - 'anonymous': no active authenticated user session.
 * - 'authenticated': valid authenticated session with credentials available.
 */
export type SessionState = 'checking' | 'anonymous' | 'authenticated';
