export function withTimeout<T>(request: PromiseLike<T>, action: string): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(
      () => reject(new Error(`${action} timed out after 10 seconds. Please try again.`)),
      10_000
    );
  });

  return Promise.race([Promise.resolve(request), timeout]).finally(() => clearTimeout(timeoutId));
}
