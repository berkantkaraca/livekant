export const roomCodePattern = /^[A-Za-z0-9_-]{22}$/;

/** @param {string} value */
export function roomCodeFromInput(value) {
  const input = value.trim();
  if (roomCodePattern.test(input)) return input;

  try {
    const url = new URL(input);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    const match = /^\/oda\/([^/]+)\/?$/.exec(url.pathname);
    return match && roomCodePattern.test(match[1]) ? match[1] : null;
  } catch {
    return null;
  }
}
