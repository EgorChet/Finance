/** fetch for outside price and rate services: gives up instead of leaving a request hanging. */
const EXTERNAL_TIMEOUT_MS = 8_000;

export function fetchExternal(url: string, init: RequestInit = {}): Promise<Response> {
  return fetch(url, { signal: AbortSignal.timeout(EXTERNAL_TIMEOUT_MS), ...init });
}
