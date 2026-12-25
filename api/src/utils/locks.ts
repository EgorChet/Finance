/**
 * One change at a time per store. Every store is one JSON document that is read, changed and written
 * back whole, so two changes that overlap would silently drop one of them.
 * In-process only: the API runs as a single instance.
 * A lock is not re-entrant: never take the same one inside itself.
 */
const tails = new Map<string, Promise<unknown>>();

export function withLock<T>(name: string, task: () => Promise<T>): Promise<T> {
  const previous = tails.get(name) ?? Promise.resolve();
  const run = previous.then(task, task);
  tails.set(name, run.catch(() => undefined));
  return run;
}
