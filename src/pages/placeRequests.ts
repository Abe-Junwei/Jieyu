// Forward and reverse lookups share a provider quota. A newer action supersedes
// both queued work and the response of any request already sent.
export function placeRequests() {
  let current = 0;
  let next = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function cancel() {
    current++;
    clearTimeout(timer);
  }
  function run<T>(send: () => Promise<T>, receive: (value: T) => void, fail: () => void) {
    cancel();
    const request = current;
    const start = () => {
      next = Date.now() + 1200;
      void send().then(
        (value) => {
          if (request === current) receive(value);
        },
        () => {
          if (request === current) fail();
        },
      );
    };
    const wait = next - Date.now();
    if (wait > 0) timer = setTimeout(start, wait);
    else start();
  }
  return { cancel, run };
}
