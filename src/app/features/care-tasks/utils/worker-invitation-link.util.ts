/**
 * Accepts a canonical Worker Portal invitation URL from the current frontend origin.
 * @param value - URL returned by the invitation endpoint.
 * @returns {string | null} Safe URL, or null when the link is unusable.
 */
export function validWorkerInvitationUrl(value: string): string | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    const url = new URL(value);
    const localHttp =
      url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
    if (
      url.origin !== window.location.origin ||
      (url.protocol !== 'https:' && !localHttp) ||
      url.username ||
      url.password ||
      url.search ||
      url.pathname !== '/worker-portal' ||
      !/^#token=[A-Za-z0-9_-]{43}$/.test(url.hash)
    ) {
      return null;
    }
    return url.href;
  } catch {
    return null;
  }
}
