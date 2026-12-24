/** Carries what a vendor's React hook returns to code that cannot call hooks, such as a connector. */
export type SessionHandle<T> = {
  /** Call it from an effect, each time the hook returns something new. */
  set: (value: T) => void;
  /** The current value, or the first one if React has not rendered yet. */
  ready: () => Promise<T>;
  /**
   * The current value if it matches, or else the next one that does. That can take forever, so give
   * it a deadline or a `signal`.
   */
  until: {
    <Match extends T>(
      matches: (value: T) => value is Match,
      options?: UntilOptions,
    ): Promise<Match>;
    (matches: (value: T) => boolean, options?: UntilOptions): Promise<T>;
  };
  /** Reports every later value, but not the current one. Returns a function that stops it. */
  subscribe: (listener: (value: T) => void) => () => void;
};
type UntilOptions = { signal?: AbortSignal | undefined };

/** Creates the bridge between a vendor's React context and its Session Connector. */
export function createSessionHandle<T>(): SessionHandle<T> {
  const listeners = new Set<(value: T) => void>();
  /** Boxed, because `undefined` is a value too. */
  let current: { value: T } | undefined;

  const subscribe = (listener: (value: T) => void): (() => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };

  const until = <Match extends T>(
    matches: ((value: T) => value is Match) | ((value: T) => boolean),
    { signal }: UntilOptions = {},
  ): Promise<Match> => {
    const isMatch = (value: T): value is Match => matches(value);
    return new Promise<Match>((resolve, reject) => {
      const check = (value: T): void => {
        try {
          if (!isMatch(value)) return;
          resolve(value);
        } catch (error) {
          reject(error);
        }
        stop();
      };
      const abort = (): void => {
        reject(signal?.reason);
        stop();
      };
      const unsubscribe = subscribe(check);
      const stop = (): void => {
        unsubscribe();
        signal?.removeEventListener("abort", abort);
      };
      signal?.addEventListener("abort", abort);
      if (signal?.aborted) abort();
      else if (current) check(current.value);
    });
  };

  return {
    set(value) {
      if (current && Object.is(current.value, value)) return;
      current = { value };
      for (const listener of listeners) listener(value);
    },
    ready: () => until(() => true),
    until,
    subscribe,
  };
}
