/** A promise that the test settles. */
export function deferred<T = void>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let settle: ((value: T) => void) | undefined;
  const promise = new Promise<T>((resolve) => {
    settle = resolve;
  });
  return { promise, resolve: (value) => settle?.(value) };
}

/** Has a wallet keep the next request for `method` waiting, until the test releases it. */
export function hold(
  provider: object,
  method: string,
): { asked: Promise<void>; release: () => void } {
  const request: (request: { method: string }) => Promise<unknown> = Reflect.get(
    provider,
    "request",
  );
  const [asked, released] = [deferred(), deferred()];
  Reflect.set(provider, "request", async (next: { method: string }) => {
    // Answered as things were when it was asked, like a slow wallet does.
    const answer = await request(next);
    if (next.method !== method) return answer;
    asked.resolve();
    await released.promise;
    return answer;
  });
  return { asked: asked.promise, release: () => released.resolve() };
}
