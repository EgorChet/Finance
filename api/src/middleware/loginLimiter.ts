/** Slows down password guessing. In memory: a restart forgets it, which is fine for one small instance. */
export const LOGIN_WINDOW_MS = 5 * 60 * 1000;
export const LOGIN_MAX_FAILURES = 10;
/**
 * All clients together. Guessing from many addresses still stops here. The price: while such an attack
 * runs, nobody can sign in anew (devices that are already signed in are not affected).
 */
export const LOGIN_MAX_FAILURES_TOTAL = 200;

type Bucket = { failures: number; resetAt: number };

export class LoginLimiter {
  private readonly clients = new Map<string, Bucket>();
  private total: Bucket = { failures: 0, resetAt: 0 };

  /** Seconds to wait before another attempt is looked at, or 0 when it may go ahead. */
  retryAfter(client: string, now = Date.now()): number {
    const own = this.clients.get(client);
    let until = 0;
    if (own && own.failures >= LOGIN_MAX_FAILURES) until = own.resetAt;
    if (this.total.failures >= LOGIN_MAX_FAILURES_TOTAL) until = Math.max(until, this.total.resetAt);
    return until > now ? Math.ceil((until - now) / 1000) : 0;
  }

  /** The window starts at the first failure and does not slide, so waiting always helps. */
  recordFailure(client: string, now = Date.now()): void {
    if (this.total.resetAt <= now) {
      this.total = { failures: 0, resetAt: now + LOGIN_WINDOW_MS };
      // Runs once per window, and the total cap bounds how many clients a window can add.
      for (const [key, bucket] of this.clients) if (bucket.resetAt <= now) this.clients.delete(key);
    }
    this.total.failures += 1;
    const own = this.clients.get(client);
    if (own && own.resetAt > now) own.failures += 1;
    else this.clients.set(client, { failures: 1, resetAt: now + LOGIN_WINDOW_MS });
  }

  recordSuccess(client: string): void {
    this.clients.delete(client);
  }
}
